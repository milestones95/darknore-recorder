import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

class SimpleDatabaseManager {
  constructor() {
    this.dataDir = path.join(__dirname, 'data');
    this.ensureDataDir();
    this.initData();
  }

  ensureDataDir() {
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
  }

  initData() {
    // Initialize demo project if not exists
    const projectsFile = path.join(this.dataDir, 'projects.json');
    if (!fs.existsSync(projectsFile)) {
      this.writeJSON(projectsFile, [{
        id: 'demo-project',
        name: 'Demo Project',
        api_key: 'demo-api-key',
        allowed_origins: 'http://localhost:*',
        created_at: new Date().toISOString()
      }]);
    }

    // Initialize other data files
    const files = ['sessions.json', 'events.json', 'artifacts.json'];
    files.forEach(file => {
      const filePath = path.join(this.dataDir, file);
      if (!fs.existsSync(filePath)) {
        this.writeJSON(filePath, []);
      }
    });
  }

  readJSON(filePath) {
    try {
      const data = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(data);
    } catch (error) {
      return [];
    }
  }

  writeJSON(filePath, data) {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
  }

  // Project methods
  createProject(id, name, apiKey, allowedOrigins = '') {
    const projects = this.readJSON(path.join(this.dataDir, 'projects.json'));
    const project = {
      id,
      name,
      api_key: apiKey,
      allowed_origins: allowedOrigins,
      created_at: new Date().toISOString()
    };
    projects.push(project);
    this.writeJSON(path.join(this.dataDir, 'projects.json'), projects);
    return project;
  }

  getProject(id) {
    const projects = this.readJSON(path.join(this.dataDir, 'projects.json'));
    return projects.find(p => p.id === id);
  }

  getProjectByApiKey(apiKey) {
    const projects = this.readJSON(path.join(this.dataDir, 'projects.json'));
    return projects.find(p => p.api_key === apiKey);
  }

  getAllProjects() {
    const projects = this.readJSON(path.join(this.dataDir, 'projects.json'));
    return projects.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }

  // Session methods
  createSession(sessionData) {
    const sessions = this.readJSON(path.join(this.dataDir, 'sessions.json'));
    const session = {
      ...sessionData,
      created_at: new Date().toISOString()
    };
    sessions.push(session);
    this.writeJSON(path.join(this.dataDir, 'sessions.json'), sessions);
    return session;
  }

  updateSessionEndTime(sessionId, endTime) {
    const sessions = this.readJSON(path.join(this.dataDir, 'sessions.json'));
    const session = sessions.find(s => s.id === sessionId);
    if (session) {
      session.end_time = endTime;
      this.writeJSON(path.join(this.dataDir, 'sessions.json'), sessions);
    }
    return session;
  }

  getSession(sessionId) {
    const sessions = this.readJSON(path.join(this.dataDir, 'sessions.json'));
    return sessions.find(s => s.id === sessionId);
  }

  getSessionsByProject(projectId, limit = 50, offset = 0) {
    const sessions = this.readJSON(path.join(this.dataDir, 'sessions.json'));
    return sessions
      .filter(s => s.project_id === projectId)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(offset, offset + limit);
  }

  getAllSessions(limit = 50, offset = 0) {
    const sessions = this.readJSON(path.join(this.dataDir, 'sessions.json'));
    const projects = this.readJSON(path.join(this.dataDir, 'projects.json'));
    
    return sessions
      .map(session => ({
        ...session,
        project_name: projects.find(p => p.id === session.project_id)?.name || 'Unknown'
      }))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(offset, offset + limit);
  }

  // Event methods
  insertEvents(events) {
    const allEvents = this.readJSON(path.join(this.dataDir, 'events.json'));
    
    events.forEach(event => {
      allEvents.push({
        ...event,
        created_at: new Date().toISOString()
      });
    });
    
    this.writeJSON(path.join(this.dataDir, 'events.json'), allEvents);
    return events.length;
  }

  getSessionEvents(sessionId) {
    const events = this.readJSON(path.join(this.dataDir, 'events.json'));
    return events
      .filter(e => e.sessionId === sessionId)
      .sort((a, b) => a.timestamp - b.timestamp);
  }

  // Artifact methods
  createArtifact(sessionId, type, storageKey, fileSize) {
    const artifacts = this.readJSON(path.join(this.dataDir, 'artifacts.json'));
    const artifact = {
      id: Date.now(),
      session_id: sessionId,
      type,
      storage_key: storageKey,
      file_size: fileSize,
      created_at: new Date().toISOString()
    };
    artifacts.push(artifact);
    this.writeJSON(path.join(this.dataDir, 'artifacts.json'), artifacts);
    return artifact;
  }

  getSessionArtifacts(sessionId) {
    const artifacts = this.readJSON(path.join(this.dataDir, 'artifacts.json'));
    return artifacts
      .filter(a => a.session_id === sessionId)
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  }

  // Clear artifacts for a session (for regeneration)
  clearSessionArtifacts(sessionId) {
    const artifacts = this.readJSON(path.join(this.dataDir, 'artifacts.json'));
    const filtered = artifacts.filter(a => a.session_id !== sessionId);
    this.writeJSON(path.join(this.dataDir, 'artifacts.json'), filtered);
    return artifacts.length - filtered.length;
  }

  // Statistics
  getProjectStats(projectId) {
    const sessions = this.readJSON(path.join(this.dataDir, 'sessions.json'));
    const events = this.readJSON(path.join(this.dataDir, 'events.json'));
    
    const projectSessions = sessions.filter(s => s.project_id === projectId);
    const projectSessionIds = projectSessions.map(s => s.id);
    const projectEvents = events.filter(e => projectSessionIds.includes(e.sessionId));
    
    return {
      sessions: projectSessions.length,
      events: projectEvents.length
    };
  }

  close() {
    // No cleanup needed for file-based storage
  }
}

export default SimpleDatabaseManager;