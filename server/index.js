import express from 'express';
import cors from 'cors';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import fs from 'fs';

import SimpleDatabaseManager from './database-simple.js';
import { convertSessionToPlaywright } from './converter.js';
import { runPlaywrightTest } from './runner-simple.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const db = new SimpleDatabaseManager();
const PORT = 3002; // Force port 3002

// Middleware - Universal CORS for all client domains
app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) return callback(null, true);
    
    // Allow localhost on any port
    if (origin.match(/^https?:\/\/localhost:\d+$/)) {
      return callback(null, true);
    }
    
    // Allow all other origins
    callback(null, true);
  },
  credentials: true, // Allow credentials for better compatibility
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'HEAD'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin'], // Explicitly allow common headers
  preflightContinue: false,
  optionsSuccessStatus: 200
}));
app.use(express.json({ limit: '10mb' }));

// Serve SDK with additional CORS headers
app.use('/sdk', (req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', '*');
  res.header('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
}, express.static(join(__dirname, '../client')));

// Serve test pages
app.use('/test', express.static(join(__dirname, '../test-pages')));

// Serve simple test
app.use(express.static(join(__dirname, '../'), {
  index: false,
  dotfiles: 'ignore'
}));

// Serve dashboard
app.use(express.static(join(__dirname, '../dist')));

// Serve artifacts
app.use('/artifacts', express.static(join(__dirname, '../artifacts')));

// Additional CORS middleware for API routes
app.use('/api', (req, res, next) => {
  // Set origin based on request origin
  const origin = req.headers.origin;
  if (origin && origin.match(/^https?:\/\/localhost:\d+$/)) {
    res.header('Access-Control-Allow-Origin', origin);
    res.header('Access-Control-Allow-Credentials', 'true');
  } else {
    res.header('Access-Control-Allow-Origin', '*');
  }
  
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, HEAD');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, Origin');
  res.header('Access-Control-Max-Age', '86400'); // Cache preflight for 24 hours
  
  // Handle preflight requests
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }
  next();
});

// API Routes

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Events ingestion endpoint
app.post('/api/events', async (req, res) => {
  console.log('🎯 POST /api/events received:', {
    method: req.method,
    url: req.url,
    headers: req.headers,
    body: req.body
  });
  
  try {
    const { events } = req.body;
    
    if (!events || !Array.isArray(events)) {
      return res.status(400).json({ error: 'Events array is required' });
    }

    if (events.length === 0) {
      return res.json({ received: 0 });
    }

    // Validate project exists
    const firstEvent = events[0];
    const project = db.getProject(firstEvent.projectId);
    if (!project) {
      console.log(`❌ Project not found: ${firstEvent.projectId}`);
      return res.status(404).json({ error: 'Project not found' });
    }

    // Create or update session
    const sessionStartEvent = events.find(e => e.type === 'session_start');
    if (sessionStartEvent) {
      const existingSession = db.getSession(sessionStartEvent.sessionId);
      if (!existingSession) {
        db.createSession({
          id: sessionStartEvent.sessionId,
          project_id: sessionStartEvent.projectId,
          start_time: new Date(sessionStartEvent.timestamp).toISOString(),
          base_url: sessionStartEvent.url,
          user_agent: sessionStartEvent.userAgent,
          viewport_width: sessionStartEvent.viewport?.width,
          viewport_height: sessionStartEvent.viewport?.height
        });
      }
    }

    // Insert events
    db.insertEvents(events);

    // Update session end time for the latest event
    const latestEvent = events[events.length - 1];
    db.updateSessionEndTime(
      latestEvent.sessionId, 
      new Date(latestEvent.timestamp).toISOString()
    );

    res.json({ received: events.length });
  } catch (error) {
    console.error('Error processing events:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get projects
app.get('/api/projects', (req, res) => {
  try {
    const projects = db.getAllProjects().map(project => ({
      ...project,
      stats: db.getProjectStats(project.id)
    }));
    res.json(projects);
  } catch (error) {
    console.error('Error fetching projects:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get sessions
app.get('/api/sessions', (req, res) => {
  try {
    const { project_id, limit = 50, offset = 0 } = req.query;
    
    let sessions;
    if (project_id) {
      sessions = db.getSessionsByProject(project_id, parseInt(limit), parseInt(offset));
    } else {
      sessions = db.getAllSessions(parseInt(limit), parseInt(offset));
    }
    
    res.json(sessions);
  } catch (error) {
    console.error('Error fetching sessions:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get session details
app.get('/api/sessions/:sessionId', (req, res) => {
  try {
    const { sessionId } = req.params;
    
    const session = db.getSession(sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const events = db.getSessionEvents(sessionId);
    const artifacts = db.getSessionArtifacts(sessionId);

    res.json({
      ...session,
      events,
      artifacts
    });
  } catch (error) {
    console.error('Error fetching session:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Generate Playwright test
app.post('/api/sessions/:sessionId/generate-test', async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { targetUrl } = req.body;

    const session = db.getSession(sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const events = db.getSessionEvents(sessionId);
    const playwrightCode = convertSessionToPlaywright(events, targetUrl || session.base_url);

    res.setHeader('Content-Type', 'text/plain');
    res.setHeader('Content-Disposition', `attachment; filename="${sessionId}.spec.js"`);
    res.send(playwrightCode);
  } catch (error) {
    console.error('Error generating test:', error);
    res.status(500).json({ error: 'Failed to generate test' });
  }
});

// Run test and generate artifacts
app.post('/api/sessions/:sessionId/run-test', async (req, res) => {
  console.log(`🎬 API: Generate artifacts request for session ${req.params.sessionId}`);
  
  try {
    const { sessionId } = req.params;
    const { targetUrl } = req.body;

    console.log(`📋 Looking up session: ${sessionId}`);
    const session = db.getSession(sessionId);
    if (!session) {
      console.log(`❌ Session not found: ${sessionId}`);
      return res.status(404).json({ error: 'Session not found' });
    }

    console.log(`📊 Getting events for session: ${sessionId}`);
    const events = db.getSessionEvents(sessionId);
    console.log(`📊 Found ${events.length} events`);
    
    // Generate test
    console.log(`🧪 Generating test code...`);
    const playwrightCode = convertSessionToPlaywright(events, targetUrl || session.base_url);
    
    // Run test and generate artifacts
    console.log(`🎬 Starting artifact generation...`);
    const artifacts = await runPlaywrightTest(sessionId, playwrightCode, targetUrl || session.base_url);
    console.log(`✅ Generated ${artifacts.length} artifacts`);
    
    // Clear existing artifacts and store new ones
    console.log(`🗑️  Clearing existing artifacts for session...`);
    const removedCount = db.clearSessionArtifacts(sessionId);
    console.log(`🗑️  Removed ${removedCount} existing artifact records`);
    
    console.log(`💾 Storing ${artifacts.length} new artifact records in database...`);
    artifacts.forEach(artifact => {
      db.createArtifact(sessionId, artifact.type, artifact.path, artifact.size);
    });

    console.log(`🎉 Success! Returning artifacts to client`);
    res.json({ artifacts });
    
  } catch (error) {
    console.error('❌ Error generating artifacts:', error);
    console.error('❌ Stack trace:', error.stack);
    
    // Always return JSON error response
    res.status(500).json({ 
      error: 'Failed to generate artifacts: ' + error.message,
      details: error.stack 
    });
  }
});

// Create new project
app.post('/api/projects', (req, res) => {
  try {
    const { name, allowedOrigins = '' } = req.body;
    
    if (!name) {
      return res.status(400).json({ error: 'Project name is required' });
    }

    const id = 'project_' + Date.now();
    const apiKey = 'key_' + Math.random().toString(36).substr(2, 16);
    
    db.createProject(id, name, apiKey, allowedOrigins);
    
    const project = db.getProject(id);
    res.status(201).json(project);
  } catch (error) {
    console.error('Error creating project:', error);
    res.status(500).json({ error: 'Failed to create project' });
  }
});

// Fallback to dashboard for SPA routing
app.get('*', (req, res) => {
  const dashboardPath = join(__dirname, '../dist/index.html');
  if (fs.existsSync(dashboardPath)) {
    res.sendFile(dashboardPath);
  } else {
    res.status(404).json({ error: 'Dashboard not built. Run npm run build first.' });
  }
});

// Error handler
app.use((error, req, res, next) => {
  console.error('Unhandled error:', error);
  res.status(500).json({ error: 'Internal server error' });
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('Shutting down server...');
  db.close();
  process.exit(0);
});

// Function to start server with retry logic
function startServer(port) {
  const server = app.listen(port, () => {
    console.log(`🚀 Server running on http://localhost:${port}`);
    console.log(`📊 Dashboard: http://localhost:${port}`);
    console.log(`🔧 SDK endpoint: http://localhost:${port}/sdk/recorder.js`);
    console.log(`📡 API endpoint: http://localhost:${port}/api`);
  }).on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log(`❌ Port ${port} is already in use. Killing existing process...`);
      // Kill any process using this port
      import('child_process').then(({ exec }) => {
        exec(`lsof -ti:${port} | xargs kill -9`, (error) => {
          if (error) {
            console.log(`❌ Failed to kill process on port ${port}:`, error.message);
            console.log(`💡 Please manually kill the process using: lsof -ti:${port} | xargs kill -9`);
            process.exit(1);
          } else {
            console.log(`✅ Killed process on port ${port}. Retrying...`);
            setTimeout(() => startServer(port), 1000);
          }
        });
      }).catch(err => {
        console.error('❌ Failed to import child_process:', err);
        process.exit(1);
      });
    } else {
      console.error('❌ Server error:', err);
      process.exit(1);
    }
  });
}

startServer(PORT);