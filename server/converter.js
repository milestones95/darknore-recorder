export function convertSessionToPlaywright(events, targetUrl) {
  console.log(`🧪 Converting ${events.length} events to Playwright test`);
  
  try {
    const testSteps = [];
    const imports = new Set(['test', 'expect']);
    
    // Filter out session_start events and sort by timestamp
    const interactionEvents = events
      .filter(event => event.type && event.type !== 'session_start')
      .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

    console.log(`📊 Processing ${interactionEvents.length} interaction events`);

    if (interactionEvents.length === 0) {
      console.log('⚠️  No interaction events found, generating empty test');
      return generateEmptyTest(targetUrl);
    }

    // Process events into Playwright steps
    interactionEvents.forEach((event, index) => {
      try {
        const step = convertEventToPlaywrightStep(event, index);
        if (step) {
          testSteps.push(step);
          
          // Add additional imports if needed
          if (step.includes('screenshot')) imports.add('screenshot');
          if (step.includes('selectOption')) imports.add('selectOption');
        }
      } catch (stepError) {
        console.error(`❌ Error processing event ${index}:`, stepError);
        console.error('Event data:', JSON.stringify(event, null, 2));
      }
    });

    console.log(`✅ Generated ${testSteps.length} test steps`);
    return generatePlaywrightTest(targetUrl, testSteps, Array.from(imports));
    
  } catch (error) {
    console.error('❌ Error in convertSessionToPlaywright:', error);
    console.error('Events data:', JSON.stringify(events, null, 2));
    throw new Error(`Test conversion failed: ${error.message}`);
  }
}

function convertEventToPlaywrightStep(event, index) {
  try {
    const metadata = typeof event.metadata === 'string' 
      ? JSON.parse(event.metadata) 
      : event.metadata || event;

    switch (event.type) {
      case 'click':
        return generateClickStep(metadata);
      
      case 'input':
        return generateInputStep(metadata);
      
      case 'select':
        return generateSelectStep(metadata);
      
      case 'navigation':
        return generateNavigationStep(metadata);

      // Handle new event types from enhanced tracker
      case 'scroll':
        return generateScrollStep(metadata);
      
      case 'hover':
        return generateHoverStep(metadata);
      
      case 'keydown':
        return generateKeydownStep(metadata);
        
      case 'form_submit':
        return generateFormSubmitStep(metadata);
      
      case 'focus':
      case 'blur':
      case 'resize':
      case 'visibility_change':
        // These events don't translate directly to Playwright actions
        return null;
      
      default:
        console.log(`⚠️  Unsupported event type: ${event.type}`);
        return null;
    }
  } catch (error) {
    console.error(`❌ Error processing event step:`, error);
    console.error('Event data:', JSON.stringify(event, null, 2));
    return null;
  }
}

function generateClickStep(event) {
  const selector = optimizeSelector(event.selector);
  
  // Add wait for element to be visible
  return `  // Click: ${event.element?.text || 'element'}
  await page.locator('${selector}').click();`;
}

function generateInputStep(event) {
  const selector = optimizeSelector(event.selector);
  const value = event.value || '';
  
  // Escape quotes in value
  const escapedValue = value.replace(/'/g, "\\'");
  
  return `  // Fill: ${event.element?.text || 'input field'}
  await page.locator('${selector}').fill('${escapedValue}');`;
}

function generateSelectStep(event) {
  const selector = optimizeSelector(event.selector);
  const value = event.value || '';
  const selectedText = event.selectedText || '';
  
  // Prefer selecting by value, fallback to text
  const selectMethod = value 
    ? `selectOption('${value}')`
    : `selectOption({ label: '${selectedText}' })`;
  
  return `  // Select: ${selectedText || value}
  await page.locator('${selector}').${selectMethod};`;
}

function generateNavigationStep(event) {
  const url = event.to;
  
  if (event.method === 'spa') {
    return `  // Wait for SPA navigation
  await page.waitForURL('${url}');`;
  } else {
    return `  // Navigate to page
  await page.goto('${url}');`;
  }
}

function generateScrollStep(event) {
  const scrollX = event.scrollX || 0;
  const scrollY = event.scrollY || 0;
  
  return `  // Scroll to position
  await page.evaluate(() => window.scrollTo(${scrollX}, ${scrollY}));`;
}

function generateHoverStep(event) {
  const selector = optimizeSelector(event.selector);
  
  return `  // Hover over element: ${event.element?.text || 'element'}
  await page.locator('${selector}').hover();`;
}

function generateKeydownStep(event) {
  const key = event.key;
  const modifiers = [];
  
  if (event.ctrlKey) modifiers.push('Control');
  if (event.metaKey) modifiers.push('Meta');
  if (event.altKey) modifiers.push('Alt');
  if (event.shiftKey) modifiers.push('Shift');
  
  if (modifiers.length > 0) {
    const modifierStr = modifiers.join('+');
    return `  // Keyboard shortcut: ${modifierStr}+${key}
  await page.keyboard.press('${modifierStr}+${key}');`;
  } else {
    return `  // Key press: ${key}
  await page.keyboard.press('${key}');`;
  }
}

function generateFormSubmitStep(event) {
  const selector = optimizeSelector(event.selector);
  
  return `  // Submit form
  await page.locator('${selector}').press('Enter');`;
}

function optimizeSelector(selector) {
  if (!selector) return '*';
  
  // Convert custom selectors to Playwright format
  if (selector.includes(':has-text(')) {
    // Convert button:has-text("Login") to button >> text="Login"
    return selector.replace(/:has-text\("([^"]+)"\)/, ' >> text="$1"');
  }
  
  // Escape quotes in selectors
  return selector.replace(/'/g, "\\'");
}

function generatePlaywrightTest(targetUrl, steps, imports = ['test', 'expect']) {
  const timestamp = new Date().toISOString().split('T')[0];
  
  return `import { ${imports.join(', ')} } from '@playwright/test';

test.describe('Recorded User Session - ${timestamp}', () => {
  test('should replay user interactions', async ({ page }) => {
    // Navigate to the target URL
    await page.goto('${targetUrl}');
    
    // Wait for page to be fully loaded
    await page.waitForLoadState('networkidle');
    
    // Take initial screenshot
    await page.screenshot({ path: 'screenshots/initial.png' });
    
    // Recorded interactions
${steps.join('\n\n')}
    
    // Take final screenshot
    await page.screenshot({ path: 'screenshots/final.png' });
    
    // Verify page is still responsive
    await expect(page).toHaveTitle(/.+/);
  });
});`;
}

function generateEmptyTest(targetUrl) {
  return `import { test, expect } from '@playwright/test';

test.describe('Recorded User Session - No Interactions', () => {
  test('should load the target page', async ({ page }) => {
    // Navigate to the target URL
    await page.goto('${targetUrl}');
    
    // Wait for page to be fully loaded
    await page.waitForLoadState('networkidle');
    
    // Take screenshot
    await page.screenshot({ path: 'screenshots/page-load.png' });
    
    // Verify page loaded successfully
    await expect(page).toHaveTitle(/.+/);
  });
});`;
}

// Additional utility functions for more sophisticated conversion

export function analyzeEventPatterns(events) {
  const patterns = {
    formFills: [],
    navigationFlows: [],
    clickSequences: []
  };
  
  let currentForm = null;
  let currentSequence = [];
  
  events.forEach((event, index) => {
    if (event.type === 'input') {
      if (!currentForm) {
        currentForm = { inputs: [], startIndex: index };
      }
      currentForm.inputs.push(event);
    } else if (event.type === 'click' && currentForm) {
      // Likely form submission
      currentForm.submitEvent = event;
      patterns.formFills.push(currentForm);
      currentForm = null;
    }
    
    // Track click sequences
    if (event.type === 'click') {
      currentSequence.push(event);
    } else {
      if (currentSequence.length > 1) {
        patterns.clickSequences.push([...currentSequence]);
      }
      currentSequence = [];
    }
    
    // Track navigation patterns
    if (event.type === 'navigation') {
      patterns.navigationFlows.push(event);
    }
  });
  
  return patterns;
}

export function generateOptimizedTest(events, targetUrl) {
  const patterns = analyzeEventPatterns(events);
  const testSteps = [];
  
  // Generate form filling functions
  patterns.formFills.forEach((form, index) => {
    const formSteps = form.inputs.map(input => 
      generateInputStep(typeof input.metadata === 'string' ? JSON.parse(input.metadata) : input)
    );
    
    testSteps.push(`  // Form ${index + 1}
${formSteps.join('\n')}
  
  // Submit form
${generateClickStep(typeof form.submitEvent.metadata === 'string' ? JSON.parse(form.submitEvent.metadata) : form.submitEvent)}`);
  });
  
  // Add remaining individual interactions
  // ... (implementation for handling non-form interactions)
  
  return generatePlaywrightTest(targetUrl, testSteps);
}