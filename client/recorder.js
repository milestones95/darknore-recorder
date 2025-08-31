(function() {
  'use strict';

  class RecorderSDK {
    constructor(projectId, config = {}) {
      this.projectId = projectId;
      this.sessionId = this.generateSessionId();
      this.events = [];
      this.config = {
        apiEndpoint: config.apiEndpoint || 'http://localhost:3002/api',
        batchSize: config.batchSize || 10,
        flushInterval: config.flushInterval || 5000,
        devMode: config.devMode || false,
        enableScrollTracking: config.enableScrollTracking !== false, // Default true
        enableHoverTracking: config.enableHoverTracking !== false, // Default true
        enableKeyboardTracking: config.enableKeyboardTracking !== false, // Default true
        enableFormTracking: config.enableFormTracking !== false, // Default true
        samplingRate: config.samplingRate || 1.0, // 1.0 = 100%, 0.5 = 50%
        maxEventsPerSession: config.maxEventsPerSession || 1000,
        excludeElements: config.excludeElements || [], // CSS selectors to exclude
        includeElementsOnly: config.includeElementsOnly || [], // Only track these selectors
        ...config
      };
      
      this.isRecording = false;
      this.startTime = Date.now();
      this.sentEventCount = 0; // Track sent events for session limits
      
      this.init();
    }

    init() {
      console.log('RecorderSDK: Initializing...', {
        devMode: this.config.devMode,
        hostname: window.location.hostname,
        projectId: this.projectId
      });
      
      // Check if we should start recording based on configuration
      if (this.config.devMode && window.location.hostname !== 'localhost') {
        console.log('RecorderSDK: Dev mode enabled but not on localhost, stopping');
        return;
      }

      // Apply sampling rate
      if (Math.random() > this.config.samplingRate) {
        console.log('RecorderSDK: Session excluded due to sampling rate');
        return;
      }

      console.log('RecorderSDK: Starting recording...');
      this.isRecording = true;
      this.setupEventListeners();
      this.startSession();
      this.startBatchTimer();
      this.setupUnloadHandler();
      console.log('RecorderSDK: Recording started successfully');
    }

    generateSessionId() {
      return 'session_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }

    startSession() {
      this.addEvent({
        type: 'session_start',
        url: window.location.href,
        userAgent: navigator.userAgent,
        viewport: {
          width: window.innerWidth,
          height: window.innerHeight
        }
      });
    }

    setupEventListeners() {
      // Click events
      document.addEventListener('click', (e) => {
        if (!this.shouldCapture(e.target)) return;
        
        this.addEvent({
          type: 'click',
          selector: this.generateSelector(e.target),
          position: { x: e.clientX, y: e.clientY },
          element: this.getElementInfo(e.target),
          viewport: this.getViewportInfo()
        });
      }, true);

      // Input events
      document.addEventListener('input', (e) => {
        if (!this.shouldCapture(e.target)) return;
        if (this.isPasswordField(e.target)) return;
        
        this.addEvent({
          type: 'input',
          selector: this.generateSelector(e.target),
          value: e.target.value,
          element: this.getElementInfo(e.target)
        });
      }, true);

      // Select change events
      document.addEventListener('change', (e) => {
        if (!this.shouldCapture(e.target)) return;
        if (e.target.tagName.toLowerCase() === 'select') {
          this.addEvent({
            type: 'select',
            selector: this.generateSelector(e.target),
            value: e.target.value,
            selectedText: e.target.options[e.target.selectedIndex]?.text,
            element: this.getElementInfo(e.target)
          });
        }
      }, true);

      // Scroll events (throttled)
      if (this.config.enableScrollTracking) {
        let scrollTimeout;
        document.addEventListener('scroll', (e) => {
          if (scrollTimeout) return;
          
          scrollTimeout = setTimeout(() => {
            this.addEvent({
              type: 'scroll',
              scrollX: window.scrollX || window.pageXOffset,
              scrollY: window.scrollY || window.pageYOffset,
              viewport: this.getViewportInfo(),
              documentSize: {
                width: document.documentElement.scrollWidth,
                height: document.documentElement.scrollHeight
              }
            });
            scrollTimeout = null;
          }, 100); // Throttle to every 100ms
        }, true);
      }

      // Hover events (throttled for important elements)
      if (this.config.enableHoverTracking) {
        let hoverTimeout;
        document.addEventListener('mouseover', (e) => {
          if (!this.shouldCapture(e.target)) return;
          if (hoverTimeout) return;
          
          hoverTimeout = setTimeout(() => {
            this.addEvent({
              type: 'hover',
              selector: this.generateSelector(e.target),
              position: { x: e.clientX, y: e.clientY },
              element: this.getElementInfo(e.target)
            });
            hoverTimeout = null;
          }, 200); // Throttle hovers
        }, true);
      }

      // Form submission events
      if (this.config.enableFormTracking) {
        document.addEventListener('submit', (e) => {
          if (!this.shouldCapture(e.target)) return;
          
          const formData = new FormData(e.target);
          const formFields = {};
          
          for (let [key, value] of formData.entries()) {
            // Don't capture sensitive fields
            const field = e.target.querySelector(`[name="${key}"]`);
            if (field && !this.isPasswordField(field)) {
              formFields[key] = value;
            }
          }
          
          this.addEvent({
            type: 'form_submit',
            selector: this.generateSelector(e.target),
            formData: formFields,
            element: this.getElementInfo(e.target)
          });
        }, true);
      }

      // Keyboard events (for accessibility and shortcuts)
      if (this.config.enableKeyboardTracking) {
        document.addEventListener('keydown', (e) => {
          // Only capture special keys and shortcuts
          if (e.ctrlKey || e.metaKey || e.altKey || 
              ['Enter', 'Escape', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
            
            this.addEvent({
              type: 'keydown',
              key: e.key,
              code: e.code,
              ctrlKey: e.ctrlKey,
              metaKey: e.metaKey,
              altKey: e.altKey,
              shiftKey: e.shiftKey,
              target: e.target.tagName.toLowerCase()
            });
          }
        }, true);
      }

      // Resize events
      window.addEventListener('resize', () => {
        this.addEvent({
          type: 'resize',
          viewport: this.getViewportInfo()
        });
      });

      // Focus/blur events for form fields
      document.addEventListener('focus', (e) => {
        if (e.target.tagName && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName.toUpperCase())) {
          this.addEvent({
            type: 'focus',
            selector: this.generateSelector(e.target),
            element: this.getElementInfo(e.target)
          });
        }
      }, true);

      document.addEventListener('blur', (e) => {
        if (e.target.tagName && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName.toUpperCase())) {
          this.addEvent({
            type: 'blur',
            selector: this.generateSelector(e.target),
            element: this.getElementInfo(e.target)
          });
        }
      }, true);

      // Navigation events
      let currentUrl = window.location.href;
      const checkUrlChange = () => {
        if (window.location.href !== currentUrl) {
          const previousUrl = currentUrl;
          currentUrl = window.location.href;
          
          this.addEvent({
            type: 'navigation',
            from: previousUrl,
            to: currentUrl,
            method: 'spa',
            viewport: this.getViewportInfo()
          });
        }
      };

      // Check for SPA navigation
      setInterval(checkUrlChange, 500);
      
      // Handle browser navigation
      window.addEventListener('popstate', () => {
        setTimeout(checkUrlChange, 10);
      });

      // Page visibility changes
      document.addEventListener('visibilitychange', () => {
        this.addEvent({
          type: 'visibility_change',
          hidden: document.hidden,
          visibilityState: document.visibilityState
        });
      });
    }

    shouldCapture(element) {
      // Check for opt-out attributes
      if (element.hasAttribute('data-recorder-ignore') || 
          element.closest('[data-recorder-ignore]')) {
        return false;
      }

      // Check custom exclude selectors
      if (this.config.excludeElements.length > 0) {
        for (const selector of this.config.excludeElements) {
          try {
            if (element.matches(selector)) {
              return false;
            }
          } catch (e) {
            console.warn('Invalid exclude selector:', selector);
          }
        }
      }

      // If include-only selectors are specified, only track those
      if (this.config.includeElementsOnly.length > 0) {
        for (const selector of this.config.includeElementsOnly) {
          try {
            if (element.matches(selector)) {
              return true;
            }
          } catch (e) {
            console.warn('Invalid include selector:', selector);
          }
        }
        return false;
      }

      // Default interactive element detection
      const tagName = element.tagName.toLowerCase();
      const interactiveTags = ['input', 'button', 'select', 'textarea', 'a'];
      const hasClickRole = element.getAttribute('role') === 'button' || 
                          element.hasAttribute('onclick') ||
                          element.style.cursor === 'pointer';
      
      return interactiveTags.includes(tagName) || hasClickRole;
    }

    isPasswordField(element) {
      const type = element.type?.toLowerCase();
      return type === 'password' || 
             element.autocomplete?.includes('password') ||
             element.name?.toLowerCase().includes('password');
    }

    generateSelector(element) {
      // Priority: data-test-id > id > role/aria-label > class path
      
      // 1. Check for test attributes
      const testId = element.getAttribute('data-test-id') || 
                    element.getAttribute('data-testid');
      if (testId) {
        return `[data-test-id="${testId}"]`;
      }

      // 2. Check for ID
      if (element.id) {
        return `#${element.id}`;
      }

      // 3. Check for role and accessible name
      const role = element.getAttribute('role');
      const ariaLabel = element.getAttribute('aria-label');
      if (role && ariaLabel) {
        return `[role="${role}"][aria-label="${ariaLabel}"]`;
      }

      // 4. Use text content for buttons/links
      if (['button', 'a'].includes(element.tagName.toLowerCase())) {
        const text = element.textContent?.trim();
        if (text && text.length < 50) {
          return `${element.tagName.toLowerCase()}:has-text("${text}")`;
        }
      }

      // 5. Fallback to CSS selector path
      return this.getCssPath(element);
    }

    getCssPath(element) {
      const path = [];
      let current = element;

      while (current && current !== document.body) {
        let selector = current.tagName.toLowerCase();
        
        if (current.className) {
          const classes = current.className.split(' ')
            .filter(cls => cls && !cls.startsWith('_')) // Skip CSS modules
            .slice(0, 2); // Limit to 2 classes
          if (classes.length) {
            selector += '.' + classes.join('.');
          }
        }

        // Add nth-child if needed for uniqueness
        const siblings = Array.from(current.parentElement?.children || [])
          .filter(el => el.tagName === current.tagName);
        if (siblings.length > 1) {
          const index = siblings.indexOf(current) + 1;
          selector += `:nth-child(${index})`;
        }

        path.unshift(selector);
        current = current.parentElement;

        // Stop at reasonable depth
        if (path.length >= 4) break;
      }

      return path.join(' > ');
    }

    getElementInfo(element) {
      return {
        tagName: element.tagName.toLowerCase(),
        type: element.type,
        name: element.name,
        className: element.className,
        text: element.textContent?.trim().slice(0, 100),
        id: element.id,
        placeholder: element.placeholder,
        title: element.title
      };
    }

    getViewportInfo() {
      return {
        width: window.innerWidth,
        height: window.innerHeight,
        scrollX: window.scrollX || window.pageXOffset,
        scrollY: window.scrollY || window.pageYOffset
      };
    }

    addEvent(event) {
      if (!this.isRecording) return;

      // Check session event limit
      const totalEvents = this.events.length + this.sentEventCount;
      if (totalEvents >= this.config.maxEventsPerSession) {
        console.log('RecorderSDK: Session event limit reached, stopping recording');
        this.isRecording = false;
        return;
      }

      const enrichedEvent = {
        ...event,
        timestamp: Date.now(),
        sessionId: this.sessionId,
        projectId: this.projectId,
        url: window.location.href,
        relativeTime: Date.now() - this.startTime
      };

      this.events.push(enrichedEvent);

      // Auto-flush if batch is full
      if (this.events.length >= this.config.batchSize) {
        this.flushEvents();
      }
    }

    startBatchTimer() {
      setInterval(() => {
        if (this.events.length > 0) {
          this.flushEvents();
        }
      }, this.config.flushInterval);
    }

    flushEvents() {
      if (this.events.length === 0) return;

      const eventsToSend = [...this.events];
      this.events = [];
      this.sentEventCount += eventsToSend.length;

      this.sendEvents(eventsToSend);
    }

    sendEvents(events) {
      const payload = JSON.stringify({ events });
      console.log('RecorderSDK: Sending events:', {
        count: events.length,
        endpoint: `${this.config.apiEndpoint}/events`,
        firstEvent: events[0]
      });

      // Use sendBeacon for reliable background delivery
      if (navigator.sendBeacon) {
        const sent = navigator.sendBeacon(
          `${this.config.apiEndpoint}/events`,
          new Blob([payload], { type: 'application/json' })
        );
        
        if (!sent) {
          console.log('RecorderSDK: sendBeacon failed, falling back to fetch');
          this.sendEventsFallback(payload);
        } else {
          console.log('RecorderSDK: Events sent via sendBeacon');
        }
      } else {
        console.log('RecorderSDK: sendBeacon not available, using fetch');
        this.sendEventsFallback(payload);
      }
    }

    sendEventsFallback(payload) {
      console.log('RecorderSDK: Using fetch fallback to send events');
      fetch(`${this.config.apiEndpoint}/events`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: payload,
        keepalive: true,
        credentials: 'omit' // Fix CORS issue
      }).then(response => {
        console.log('RecorderSDK: Fetch response:', response.status, response.statusText);
        return response.json();
      }).then(data => {
        console.log('RecorderSDK: Events sent successfully:', data);
      }).catch(error => {
        console.error('RecorderSDK: Failed to send events via fetch:', error);
      });
    }

    setupUnloadHandler() {
      const flushOnUnload = () => {
        if (this.events.length > 0) {
          this.flushEvents();
        }
      };

      window.addEventListener('beforeunload', flushOnUnload);
      window.addEventListener('pagehide', flushOnUnload);
      
      // Handle visibility change (tab switch, minimize)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          flushOnUnload();
        }
      });
    }

    // Public API
    stop() {
      this.isRecording = false;
      this.flushEvents();
    }

    getSessionId() {
      return this.sessionId;
    }
  }

  // Auto-initialize from script tag attributes
  function init() {
    const script = document.currentScript || 
      document.querySelector('script[data-project-id]');
    
    if (!script) {
      console.error('RecorderSDK: Could not find script tag with data-project-id');
      return;
    }

    let projectId = script.getAttribute('data-project-id');
    if (!projectId) {
      console.error('RecorderSDK: data-project-id attribute is required');
      return;
    }
    
    // Fallback to correct project ID if using old demo-project
    if (projectId === 'demo-project') {
      projectId = 'project_1756612360400';
      console.log('RecorderSDK: Updated project ID from demo-project to project_1756612360400');
    }

    const config = {
      apiEndpoint: script.getAttribute('data-api-endpoint'),
      devMode: script.hasAttribute('data-dev-mode'),
      batchSize: parseInt(script.getAttribute('data-batch-size')) || undefined,
      flushInterval: parseInt(script.getAttribute('data-flush-interval')) || undefined
    };

    // Remove undefined values
    Object.keys(config).forEach(key => {
      if (config[key] === undefined || config[key] === null) {
        delete config[key];
      }
    });

    window.RecorderSDK = new RecorderSDK(projectId, config);
  }

  // Initialize when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();