# 🔌 Client Integration Guide

## ✅ Universal CORS-Free Integration

Your Recorder SDK is now configured to work with **ANY domain** without CORS issues!

### 🚀 Quick Start - Single Script Tag

Add this **ONE LINE** to your website:

```html
<script 
  src="http://localhost:3002/sdk/recorder.js" 
  data-project-id="your-project-id"
></script>
```

That's it! Recording starts automatically. ✨

---

## 🏗️ Framework-Specific Integration

### **React / Next.js**

```jsx
// In your main component or _app.js
useEffect(() => {
  const script = document.createElement('script');
  script.src = 'http://localhost:3002/sdk/recorder.js';
  script.setAttribute('data-project-id', 'react-app');
  document.body.appendChild(script);

  return () => {
    // Cleanup if needed
    document.body.removeChild(script);
  };
}, []);
```

### **Vue / Nuxt.js**

```js
// In main.js or nuxt.config.js
mounted() {
  const script = document.createElement('script');
  script.src = 'http://localhost:3002/sdk/recorder.js';
  script.dataset.projectId = 'vue-app';
  document.body.appendChild(script);
}
```

### **Angular**

```typescript
// In app.component.ts
ngOnInit() {
  const script = document.createElement('script');
  script.src = 'http://localhost:3002/sdk/recorder.js';
  script.setAttribute('data-project-id', 'angular-app');
  document.body.appendChild(script);
}
```

### **HTML/PHP/WordPress**

```html
<!-- Add anywhere in your <body> or <head> -->
<script 
  src="http://localhost:3002/sdk/recorder.js" 
  data-project-id="my-website"
></script>
```

---

## ⚙️ Configuration Options

### **Production Configuration:**

```html
<script 
  src="http://localhost:3002/sdk/recorder.js" 
  data-project-id="production-site"
  data-sampling-rate="0.1"
  data-max-events-per-session="500"
  data-exclude-elements=".sensitive,.private"
  data-enable-scroll-tracking="true"
  data-enable-hover-tracking="false"
></script>
```

### **Available Options:**

| Attribute | Default | Description |
|-----------|---------|-------------|
| `data-project-id` | *required* | Your project identifier |
| `data-sampling-rate` | `1.0` | Recording rate (0.1 = 10%, 1.0 = 100%) |
| `data-max-events-per-session` | `1000` | Max events per session |
| `data-exclude-elements` | `""` | CSS selectors to ignore |
| `data-include-elements-only` | `""` | Only track these selectors |
| `data-enable-scroll-tracking` | `true` | Track scrolling |
| `data-enable-hover-tracking` | `true` | Track mouse hovers |
| `data-enable-keyboard-tracking` | `true` | Track shortcuts |
| `data-enable-form-tracking` | `true` | Track form submissions |

---

## 🔒 Privacy Controls

### **Exclude Sensitive Elements:**

```html
<!-- Method 1: Data attribute -->
<input type="text" data-recorder-ignore placeholder="Sensitive data">

<!-- Method 2: CSS selectors -->
<script data-exclude-elements=".payment,.personal-info">
```

### **Track Only Specific Elements:**

```html
<!-- Only track elements with data-track -->
<script data-include-elements-only="[data-track]">

<button data-track>Important Button</button>  <!-- ✅ Tracked -->
<button>Regular Button</button>               <!-- ❌ Ignored -->
```

---

## 🌐 CORS-Free Guarantee

✅ **Works from ANY domain**  
✅ **No CORS configuration needed**  
✅ **No server-side changes required**  
✅ **Works with localhost, staging, production**  
✅ **Compatible with all modern frameworks**  

---

## 📊 View Your Data

1. **Dashboard:** http://localhost:3002
2. **Generate tests/videos:** Click "🎬 Generate Video & Screenshots"
3. **Download artifacts:** Tests, videos, screenshots automatically generated

---

## 🚨 Integration Checklist

- [ ] Add script tag to your website
- [ ] Set `data-project-id` to identify your project
- [ ] Test on your domain - should work immediately
- [ ] Check dashboard for recorded sessions
- [ ] Configure privacy settings if needed
- [ ] Set sampling rate for production (e.g., 0.1 = 10%)

**Need help?** All integrations are CORS-free and should work immediately! 🎉