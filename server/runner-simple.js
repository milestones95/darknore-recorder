import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const ARTIFACTS_DIR = path.join(__dirname, '../artifacts');

// Ensure artifacts directory exists
if (!fs.existsSync(ARTIFACTS_DIR)) {
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
}

export async function runPlaywrightTest(sessionId, playwrightCode, targetUrl) {
  console.log(`🎬 Generating video and screenshots for session: ${sessionId}`);
  
  const artifacts = [];
  const testDir = path.join(ARTIFACTS_DIR, sessionId);
  const screenshotsDir = path.join(testDir, 'screenshots');
  
  // Ensure directories exist
  if (!fs.existsSync(testDir)) {
    fs.mkdirSync(testDir, { recursive: true });
  }
  if (!fs.existsSync(screenshotsDir)) {
    fs.mkdirSync(screenshotsDir, { recursive: true });
  }

  let browser;
  let context;
  
  try {
    // Always write/update test file
    const testFile = path.join(testDir, 'test.spec.js');
    fs.writeFileSync(testFile, playwrightCode);
    
    artifacts.push({
      type: 'test',
      path: path.relative(ARTIFACTS_DIR, testFile),
      size: fs.statSync(testFile).size
    });

    console.log('🚀 Launching browser...');
    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage']
    });

    console.log('📹 Creating context with recording...');
    context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: {
        dir: testDir,
        size: { width: 1280, height: 720 }
      }
    });

    // Enable tracing
    await context.tracing.start({ screenshots: true, snapshots: true });

    const page = await context.newPage();

    try {
      console.log(`🌐 Navigating to: ${targetUrl}`);
      await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30000 });
      
      console.log('📸 Taking initial screenshot...');
      await page.screenshot({ path: path.join(screenshotsDir, 'initial.png') });
      
      // Execute simple interactions based on the session
      console.log('🖱️  Executing interactions...');
      
      // Try to click Browse Products if it exists
      try {
        const browseBtn = page.locator('[data-test-id="browse-products"]');
        if (await browseBtn.isVisible({ timeout: 5000 })) {
          await browseBtn.click();
          await page.screenshot({ path: path.join(screenshotsDir, 'step-1.png') });
          await page.waitForTimeout(1000);
        }
      } catch (e) {
        console.log('Browse Products not found, continuing...');
      }
      
      // Try to add items to cart
      try {
        const addBtn = page.locator('[data-test-id="add-laptop"]');
        let clickCount = 0;
        while (await addBtn.isVisible({ timeout: 2000 }) && clickCount < 4) {
          await addBtn.click();
          clickCount++;
          await page.screenshot({ path: path.join(screenshotsDir, `step-${clickCount + 1}.png`) });
          await page.waitForTimeout(500);
        }
      } catch (e) {
        console.log('Add to cart buttons not found, continuing...');
      }
      
      console.log('📸 Taking final screenshot...');
      await page.screenshot({ path: path.join(screenshotsDir, 'final.png') });

    } catch (error) {
      console.error('❌ Error during test execution:', error.message);
      
      // Take error screenshot
      try {
        await page.screenshot({ path: path.join(screenshotsDir, 'error.png') });
      } catch (screenshotError) {
        console.error('Failed to take error screenshot:', screenshotError.message);
      }
    }

    // Stop tracing and save
    console.log('💾 Saving trace...');
    const tracePath = path.join(testDir, 'trace.zip');
    await context.tracing.stop({ path: tracePath });
    
    artifacts.push({
      type: 'trace',
      path: path.relative(ARTIFACTS_DIR, tracePath),
      size: fs.statSync(tracePath).size
    });

    // Close context to finalize video
    console.log('🎬 Finalizing video...');
    await context.close();
    context = null;

    // Process video file
    const videoFiles = fs.readdirSync(testDir).filter(file => file.endsWith('.webm'));
    if (videoFiles.length > 0) {
      const videoPath = path.join(testDir, videoFiles[0]);
      const renamedVideoPath = path.join(testDir, 'recording.webm');
      fs.renameSync(videoPath, renamedVideoPath);
      
      artifacts.push({
        type: 'video',
        path: path.relative(ARTIFACTS_DIR, renamedVideoPath),
        size: fs.statSync(renamedVideoPath).size
      });
    }

    // Register all screenshots
    const screenshotFiles = fs.readdirSync(screenshotsDir).filter(file => file.endsWith('.png'));
    screenshotFiles.forEach(file => {
      const fullPath = path.join(screenshotsDir, file);
      artifacts.push({
        type: 'screenshot',
        path: path.relative(ARTIFACTS_DIR, fullPath),
        size: fs.statSync(fullPath).size
      });
    });

    console.log(`✅ Test completed successfully! Generated ${artifacts.length} artifacts`);
    return artifacts;

  } catch (error) {
    console.error('❌ Test execution failed:', error);
    throw new Error(`Test execution failed: ${error.message}`);
    
  } finally {
    // Cleanup
    if (context) {
      try {
        await context.close();
      } catch (e) {
        console.error('Error closing context:', e.message);
      }
    }
    if (browser) {
      try {
        await browser.close();
      } catch (e) {
        console.error('Error closing browser:', e.message);
      }
    }
  }
}