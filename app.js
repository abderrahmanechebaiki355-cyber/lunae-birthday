/**
 * Premium Lunar Birthday Experience
 * Core Application Controller
 */

// Global State
const STATE = {
  activeScreen: 'intro', // 'intro', 'poetry', 'letter'
  currentVerseIndex: 0,
  isDragging: false,
  autoRotate: true,
  autoRotateTimer: null,
  audioPlaying: false
};

// Phase Descriptions (Arabic labels matching dates/verse states)
const PHASE_LABELS = [
  "هلال متزايد (١ يوليو) 🌙",
  "تربيع أول 🌓",
  "أحدب متزايد 🌔",
  "بدر مكتمل 🌕"
];

// Phase Lighting Angles (radians) for Sun positioning
const PHASE_ANGLES = [
  Math.PI * 0.4,  // Waxing Crescent
  Math.PI * 0.5,  // First Quarter
  Math.PI * 0.7,  // Waxing Gibbous
  Math.PI * 1.0   // Full Moon
];

// DOM Elements
const dom = {
  canvas: document.getElementById('space-canvas'),
  audioBtn: document.getElementById('audio-btn'),
  audioStatusTxt: document.getElementById('audio-status-txt'),
  enterBtn: document.getElementById('enter-btn'),
  prevBtn: document.getElementById('prev-btn'),
  nextBtn: document.getElementById('next-btn'),
  toLetterBtn: document.getElementById('to-letter-btn'),
  envelope: document.getElementById('envelope'),
  letterCard: document.getElementById('letter-card'),
  closeLetterBtn: document.getElementById('close-letter-btn'),
  restartBtn: document.getElementById('restart-btn'),
  phaseLbl: document.getElementById('phase-lbl'),
  screens: {
    intro: document.getElementById('screen-intro'),
    poetry: document.getElementById('screen-poetry'),
    letter: document.getElementById('screen-letter')
  },
  verseCards: document.querySelectorAll('.verse-card'),
  phaseDots: document.querySelectorAll('.phase-dot')
};

/* -------------------------------------------------------------
 * 1. WEB AUDIO API - Ambient Synthesizer (Zero-Network-Dependency)
 * ------------------------------------------------------------- */
let audioCtx = null;
let delayNode = null;
let masterGain = null;
let melodyInterval = null;

function initAudio() {
  if (audioCtx) return;
  
  // Create Audio Context
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  
  // Master volume control
  masterGain = audioCtx.createGain();
  masterGain.gain.setValueAtTime(0.0, audioCtx.currentTime); // start silent
  
  // Reverb Delay effect
  delayNode = audioCtx.createDelay(2.0);
  delayNode.delayTime.setValueAtTime(0.7, audioCtx.currentTime);
  
  const feedback = audioCtx.createGain();
  feedback.gain.setValueAtTime(0.45, audioCtx.currentTime);
  
  // Connect feedback loop
  delayNode.connect(feedback);
  feedback.connect(delayNode);
  
  // Lowpass filter for warm, dreamy texture
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(750, audioCtx.currentTime);
  
  // Connections
  masterGain.connect(filter);
  filter.connect(audioCtx.destination);
  
  masterGain.connect(delayNode);
  delayNode.connect(filter);
  
  // Fade in master volume
  masterGain.gain.linearRampToValueAtTime(0.06, audioCtx.currentTime + 2.0);
  
  // Start playing looping ambient melody (F# major pentatonic scale)
  playAmbientMelody();
}

function playAmbientMelody() {
  // F# major pentatonic notes (Hz)
  const notes = [
    185.00, // F#3
    277.18, // C#4
    311.13, // D#4
    369.99, // F#4
    415.30, // G#4
    466.16, // A#4
    554.37, // C#5
    622.25, // D#5
    739.99  // F#5
  ];
  
  let step = 0;
  
  melodyInterval = setInterval(() => {
    if (!audioCtx || audioCtx.state === 'suspended') return;
    
    const now = audioCtx.currentTime;
    
    // Slow deep root pad (F#3 or C#4)
    if (step % 8 === 0) {
      const rootFreq = step % 16 === 0 ? 185.00 : 277.18;
      triggerTone(rootFreq, now, 4.0, 0.45, 'triangle');
    }
    
    // Soft high chime note
    if (step % 2 === 0 && Math.random() > 0.25) {
      // Pick random note from high register
      const chimeFreq = notes[4 + Math.floor(Math.random() * (notes.length - 4))];
      // Delay slightly for humanized float
      const chimeTime = now + (Math.random() * 0.3);
      triggerTone(chimeFreq, chimeTime, 2.5, Math.random() * 0.2 + 0.1, 'sine');
    }
    
    step++;
  }, 1400);
}

function triggerTone(freq, time, duration, volume, type = 'sine') {
  if (!audioCtx) return;
  
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  
  osc.type = type;
  osc.frequency.setValueAtTime(freq, time);
  
  // Soft ADSR envelope
  gain.gain.setValueAtTime(0, time);
  gain.gain.linearRampToValueAtTime(volume, time + 0.2); // attack
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration); // decay/release
  
  osc.connect(gain);
  gain.connect(masterGain);
  
  osc.start(time);
  osc.stop(time + duration);
}

function toggleAudio() {
  if (!audioCtx) {
    initAudio();
    STATE.audioPlaying = true;
    dom.audioBtn.classList.add('playing');
    dom.audioStatusTxt.textContent = "صوت الخلفية";
    return;
  }
  
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
    STATE.audioPlaying = true;
    dom.audioBtn.classList.add('playing');
    dom.audioStatusTxt.textContent = "صوت الخلفية";
  } else if (audioCtx.state === 'running') {
    audioCtx.suspend();
    STATE.audioPlaying = false;
    dom.audioBtn.classList.remove('playing');
    dom.audioStatusTxt.textContent = "كتم الصوت";
  }
}


/* -------------------------------------------------------------
 * 2. THREE.JS - Visual Setup
 * ------------------------------------------------------------- */
let scene, camera, renderer;
let moonMesh;
let keyLight, rimLight, fillLight;
let particleSystem;

// Lerp targets for interactive movements
let targetRotationX = 0;
let targetRotationY = 0;
let targetCameraX = 0;
let targetCameraY = 0;
let targetCameraZ = 6.0; // zoom level
let targetLightAngle = PHASE_ANGLES[0];
let currentLightAngle = PHASE_ANGLES[0];

function initThree() {
  // Scene
  scene = new THREE.Scene();
  
  // Camera - adjusted FOV for iPhone compatibility
  camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, targetCameraZ);
  
  // Renderer
  renderer = new THREE.WebGLRenderer({
    canvas: dom.canvas,
    antialias: true,
    alpha: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // limit to 2 for mobile performance
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  
  // 1. Moon Texture & Material Selection
  let moonMaterial;
  const isLocalFile = window.location.protocol === 'file:';
  
  if (isLocalFile) {
    console.log("Local file:// protocol detected. Using procedural fallback textures to prevent CORS issues.");
    const textures = generateMoonTextures();
    moonMaterial = new THREE.MeshStandardMaterial({
      map: textures.diffuse,
      bumpMap: textures.bump,
      bumpScale: 0.08,
      roughness: 0.90,
      metalness: 0.05,
      color: 0xffffff
    });
  } else {
    console.log("Web server detected. Loading high-resolution moon texture maps.");
    const loader = new THREE.TextureLoader();
    const diffuseTexture = loader.load('textures/moon_diffuse.jpg');
    const normalTexture = loader.load('textures/moon_normal.jpg');
    
    // Configure sRGB colorspace for realistic colors in Three.js
    if (THREE.SRGBColorSpace) {
      diffuseTexture.colorSpace = THREE.SRGBColorSpace;
    } else if (diffuseTexture.encoding) {
      diffuseTexture.encoding = THREE.sRGBEncoding;
    }
    
    moonMaterial = new THREE.MeshStandardMaterial({
      map: diffuseTexture,
      normalMap: normalTexture,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.92,
      metalness: 0.08,
      color: 0xffffff
    });
  }
  
  // Sphere geometry (radius, segments)
  const geometry = new THREE.SphereGeometry(1.6, 64, 64);
  moonMesh = new THREE.Mesh(geometry, moonMaterial);
  scene.add(moonMesh);
  
  // 2. Lighting Setup
  // Sun directional light (simulates phases)
  keyLight = new THREE.DirectionalLight(0xfff8fa, 1.25); // soft pearl-white with a blush tint
  scene.add(keyLight);
  
  // Glowing rim backlight
  rimLight = new THREE.DirectionalLight(0xffd6dd, 1.6); // soft blush pink rim
  rimLight.position.set(-6, 0, -6);
  scene.add(rimLight);
  
  // Ambient fill light (avoids pure black shadows)
  fillLight = new THREE.AmbientLight(0x24191c, 0.45); // warm dark chocolate/rose fill
  scene.add(fillLight);
  
  // Update light positioning based on current angle
  updateKeyLightPosition(currentLightAngle);
  
  // 3. Floating Stars / Particles
  initParticles();
  
  // 4. Attach Events
  window.addEventListener('resize', onWindowResize);
  initDragControls();
  
  // Start animation loop
  animate();
}

/**
 * Procedural Texture Canvas Painter
 * Generates custom diffuse & bump textures with realistic craters
 * and colors matching the blush pink/pearl white luxurious palette.
 */
function generateMoonTextures() {
  const width = 1024; // optimized size for fluid mobile rendering
  const height = 512;
  
  const diffuseCanvas = document.createElement('canvas');
  diffuseCanvas.width = width;
  diffuseCanvas.height = height;
  const diffCtx = diffuseCanvas.getContext('2d');
  
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bumpCtx = bumpCanvas.getContext('2d');
  
  // Base Diffuse: Delicate matte blush pink / pearl white / light grey
  const baseGrad = diffCtx.createLinearGradient(0, 0, width, 0);
  baseGrad.addColorStop(0, '#ebd0d4'); // blush pink
  baseGrad.addColorStop(0.35, '#f4e3e5'); // warm pearl-pink
  baseGrad.addColorStop(0.7, '#d2b5b9'); // muted pink-grey shadows
  baseGrad.addColorStop(1, '#ebd0d4');
  diffCtx.fillStyle = baseGrad;
  diffCtx.fillRect(0, 0, width, height);
  
  // Base Bump: Neutral grey
  bumpCtx.fillStyle = '#808080';
  bumpCtx.fillRect(0, 0, width, height);
  
  // Draw Darker Blush Maria (plains)
  diffCtx.fillStyle = 'rgba(180, 130, 138, 0.35)';
  bumpCtx.fillStyle = 'rgba(110, 110, 110, 0.25)'; // slight indent
  
  const maria = [
    {x: 0.18, y: 0.32, r: 0.12},
    {x: 0.32, y: 0.42, r: 0.15},
    {x: 0.58, y: 0.28, r: 0.18},
    {x: 0.72, y: 0.55, r: 0.13},
    {x: 0.44, y: 0.68, r: 0.14},
    {x: 0.82, y: 0.38, r: 0.11}
  ];
  
  maria.forEach(m => {
    const mx = m.x * width;
    const my = m.y * height;
    const mr = m.r * width;
    
    // Diffuse plain
    diffCtx.beginPath();
    diffCtx.arc(mx, my, mr, 0, Math.PI * 2);
    diffCtx.fill();
    
    // Bump plain
    bumpCtx.beginPath();
    bumpCtx.arc(mx, my, mr, 0, Math.PI * 2);
    bumpCtx.fill();
  });
  
  // Add granular surface noise
  const diffImg = diffCtx.getImageData(0, 0, width, height);
  const diffData = diffImg.data;
  const bumpImg = bumpCtx.getImageData(0, 0, width, height);
  const bumpData = bumpImg.data;
  
  for (let i = 0; i < diffData.length; i += 4) {
    const noise = (Math.random() - 0.5) * 10;
    diffData[i] = Math.min(255, Math.max(0, diffData[i] + noise));
    diffData[i+1] = Math.min(255, Math.max(0, diffData[i+1] + noise * 0.95));
    diffData[i+2] = Math.min(255, Math.max(0, diffData[i+2] + noise * 0.85));
    
    const bumpNoise = (Math.random() - 0.5) * 8;
    bumpData[i] = Math.min(255, Math.max(0, bumpData[i] + bumpNoise));
    bumpData[i+1] = Math.min(255, Math.max(0, bumpData[i+1] + bumpNoise));
    bumpData[i+2] = Math.min(255, Math.max(0, bumpData[i+2] + bumpNoise));
  }
  diffCtx.putImageData(diffImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  
  // Crater Painter helper
  function drawCrater(x, y, radius) {
    // 1. Color details (simulate lit rim / shadow)
    const angle = Math.PI * 0.75;
    const offset = radius * 0.12;
    const dx = Math.cos(angle) * offset;
    const dy = Math.sin(angle) * offset;
    
    // Light rim on diffuse (top-left)
    diffCtx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    diffCtx.lineWidth = Math.max(1.0, radius * 0.08);
    diffCtx.beginPath();
    diffCtx.arc(x + dx, y + dy, radius, 0, Math.PI * 2);
    diffCtx.stroke();
    
    // Dark shadow rim on diffuse (bottom-right)
    diffCtx.strokeStyle = 'rgba(130, 100, 105, 0.35)';
    diffCtx.beginPath();
    diffCtx.arc(x - dx, y - dy, radius, 0, Math.PI * 2);
    diffCtx.stroke();
    
    // Central peak on diffuse (larger craters)
    if (radius > 16) {
      diffCtx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      diffCtx.beginPath();
      diffCtx.arc(x + dx*0.5, y + dy*0.5, radius * 0.12, 0, Math.PI * 2);
      diffCtx.fill();
    }
    
    // 2. Height/Bump details
    // Raised rim (light grey height)
    bumpCtx.strokeStyle = '#9f9f9f';
    bumpCtx.lineWidth = Math.max(1.2, radius * 0.12);
    bumpCtx.beginPath();
    bumpCtx.arc(x, y, radius, 0, Math.PI * 2);
    bumpCtx.stroke();
    
    // Depressed bowl (dark gradient)
    const grad = bumpCtx.createRadialGradient(x, y, 0, x, y, radius);
    grad.addColorStop(0, '#4a4a4a'); // deep center
    grad.addColorStop(0.7, '#606060');
    grad.addColorStop(0.9, '#808080'); // flat height
    grad.addColorStop(1, '#9f9f9f'); // outer rim
    
    bumpCtx.fillStyle = grad;
    bumpCtx.beginPath();
    bumpCtx.arc(x, y, radius * 0.9, 0, Math.PI * 2);
    bumpCtx.fill();
    
    // Central peak on bump map
    if (radius > 16) {
      bumpCtx.fillStyle = '#acacac'; // raised peak
      bumpCtx.beginPath();
      bumpCtx.arc(x, y, radius * 0.08, 0, Math.PI * 2);
      bumpCtx.fill();
    }
  }
  
  // Deterministic seed generation
  let seed = 88;
  function seededRandom() {
    let x = Math.sin(seed++) * 10000;
    return x - Math.floor(x);
  }
  
  // Draw craters
  const count = 140;
  for (let i = 0; i < count; i++) {
    const x = seededRandom() * width;
    const y = 0.08 * height + seededRandom() * 0.84 * height; // buffer poles
    const radius = 3 + Math.pow(seededRandom(), 3.5) * 50; // mostly smaller craters
    
    drawCrater(x, y, radius);
    
    // Boundary Wrapping for continuous mapping
    if (x - radius < 0) drawCrater(x + width, y, radius);
    if (x + radius > width) drawCrater(x - width, y, radius);
  }
  
  // Create textures
  const diffTexture = new THREE.CanvasTexture(diffuseCanvas);
  const bumpTexture = new THREE.CanvasTexture(bumpCanvas);
  
  diffTexture.wrapS = THREE.RepeatWrapping;
  bumpTexture.wrapS = THREE.RepeatWrapping;
  
  return { diffuse: diffTexture, bump: bumpTexture };
}

/**
 * Sets directional Sun light vector based on spherical coordinates
 */
function updateKeyLightPosition(angle) {
  const radius = 8.0;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;
  // keep light slightly elevated (y=1.5)
  keyLight.position.set(x, 1.5, z);
}

/**
 * Custom particle system simulating soft glowing drift stars
 */
function initParticles() {
  const particleCount = window.innerWidth < 480 ? 400 : 750; // optimize for iPhone performance
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(particleCount * 3);
  
  for (let i = 0; i < particleCount * 3; i += 3) {
    // Distribute randomly in a bounding box, avoiding the central sphere
    let x = (Math.random() - 0.5) * 16;
    let y = (Math.random() - 0.5) * 16;
    let z = (Math.random() - 0.5) * 10 - 2.5; // push slightly back
    
    // Ensure points are not inside the moon mesh radius
    const distance = Math.sqrt(x*x + y*y + z*z);
    if (distance < 2.0) {
      x *= 2.0;
      y *= 2.0;
    }
    
    positions[i] = x;
    positions[i+1] = y;
    positions[i+2] = z;
  }
  
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  
  // Procedural Particle Glow Map
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  
  const grad = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.2, 'rgba(246, 230, 232, 0.7)');
  grad.addColorStop(0.6, 'rgba(236, 213, 216, 0.15)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  
  const texture = new THREE.CanvasTexture(canvas);
  
  const material = new THREE.PointsMaterial({
    size: 0.05,
    map: texture,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  
  particleSystem = new THREE.Points(geometry, material);
  scene.add(particleSystem);
}

/**
 * Handle screen resizes and adjust WebGL buffers
 */
function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
}

/**
 * Touch/Mouse rotation handling with inertia
 */
function initDragControls() {
  let isPointerDown = false;
  let prevX = 0;
  let prevY = 0;
  
  // Start interaction
  function handleStart(x, y) {
    isPointerDown = true;
    STATE.isDragging = true;
    STATE.autoRotate = false;
    
    // Clear auto-rotation delay
    if (STATE.autoRotateTimer) clearTimeout(STATE.autoRotateTimer);
    
    prevX = x;
    prevY = y;
  }
  
  // Dragging
  function handleMove(x, y) {
    if (!isPointerDown) return;
    
    const dx = x - prevX;
    const dy = y - prevY;
    
    // Scale rotation mapping depending on viewport size
    const sensitivity = 0.005;
    targetRotationY += dx * sensitivity;
    targetRotationX += dy * sensitivity;
    
    // Constrain pitch rotation (X axis) to prevent vertical flips
    const limit = Math.PI / 3;
    targetRotationX = Math.min(limit, Math.max(-limit, targetRotationX));
    
    prevX = x;
    prevY = y;
  }
  
  // Finish interaction
  function handleEnd() {
    isPointerDown = false;
    STATE.isDragging = false;
    
    // Resume auto-rotation after 3 seconds of inactivity
    STATE.autoRotateTimer = setTimeout(() => {
      STATE.autoRotate = true;
    }, 3000);
  }
  
  // Pointer Events support both Mouse & Touch (iOS and Android)
  window.addEventListener('pointerdown', (e) => {
    // Avoid interfering with buttons or inputs
    if (e.target.closest('button') || e.target.closest('.verse-card') || e.target.closest('.letter-card') || e.target.closest('.envelope')) return;
    handleStart(e.clientX, e.clientY);
  });
  
  window.addEventListener('pointermove', (e) => {
    if (isPointerDown) {
      handleMove(e.clientX, e.clientY);
    } else {
      // Parallax effect on desktop when mouse moves
      targetCameraX = ((e.clientX / window.innerWidth) - 0.5) * 0.8;
      targetCameraY = -((e.clientY / window.innerHeight) - 0.5) * 0.8;
    }
  });
  
  window.addEventListener('pointerup', handleEnd);
  window.addEventListener('pointercancel', handleEnd);
  
  // Prevent default touch behavior (scrolling) only when dragging the moon
  window.addEventListener('touchmove', (e) => {
    if (isPointerDown) {
      if (e.cancelable) e.preventDefault();
    }
  }, { passive: false });
}

/**
 * Render animation frame
 */
function animate() {
  requestAnimationFrame(animate);
  
  if (moonMesh) {
    // Auto Rotation drift
    if (STATE.autoRotate) {
      targetRotationY += 0.0006;
    }
    
    // Lerp rotation coordinates for inertia smoothness
    moonMesh.rotation.y += (targetRotationY - moonMesh.rotation.y) * 0.07;
    moonMesh.rotation.x += (targetRotationX - moonMesh.rotation.x) * 0.07;
  }
  
  if (particleSystem) {
    // Drifting background stars
    particleSystem.rotation.y += 0.00015;
    particleSystem.rotation.x += 0.00008;
  }
  
  // Lerp Camera parallax shifts
  camera.position.x += (targetCameraX - camera.position.x) * 0.05;
  camera.position.y += (targetCameraY - camera.position.y) * 0.05;
  camera.position.z += (targetCameraZ - camera.position.z) * 0.05;
  
  // Lerp Sun lighting transition (moon phase shadows)
  currentLightAngle += (targetLightAngle - currentLightAngle) * 0.045;
  updateKeyLightPosition(currentLightAngle);
  
  renderer.render(scene, camera);
}


/* -------------------------------------------------------------
 * 3. APPLICATION LOGIC & STATE TRANSITIONS
 * ------------------------------------------------------------- */

/**
 * Shifts app to a new display state (Intro -> Poetry -> Letter)
 * Adjusts overlay class triggers, camera positions, and moon layout
 */
function changeScreen(screenName) {
  // Reset transitions
  Object.keys(dom.screens).forEach(key => {
    dom.screens[key].classList.remove('active');
  });
  
  STATE.activeScreen = screenName;
  
  // Apply Screen Specific adjustments
  if (screenName === 'intro') {
    dom.screens.intro.classList.add('active');
    
    // Moon centered, default view
    targetCameraZ = window.innerWidth < 480 ? 5.5 : 4.5;
    targetCameraX = 0;
    targetCameraY = 0;
    
  } else if (screenName === 'poetry') {
    dom.screens.poetry.classList.add('active');
    
    // Moon shifted slightly upwards to make room for bottom text on mobile
    if (window.innerWidth < 480) {
      targetCameraZ = 5.2;
      targetCameraY = 0.7; // shift moon up
      targetCameraX = 0;
    } else {
      // Desktop: moon on the left, card on the right
      targetCameraZ = 4.2;
      targetCameraY = 0;
      targetCameraX = -1.1; // shift moon left
    }
    
    // Reset poetry slide indicators
    showVerse(STATE.currentVerseIndex);
    
  } else if (screenName === 'letter') {
    dom.screens.letter.classList.add('active');
    
    // Setup letter views
    dom.envelope.style.display = 'flex';
    dom.envelope.style.opacity = '1';
    dom.letterCard.classList.remove('open');
    
    // Moon scaled down visually / pushed back into distance
    if (window.innerWidth < 480) {
      targetCameraZ = 7.5;
      targetCameraY = 1.6;
      targetCameraX = 0;
    } else {
      targetCameraZ = 6.0;
      targetCameraY = 0;
      targetCameraX = 1.8; // shift moon right
    }
    
    dom.phaseLbl.textContent = "الرسالة السرية ✉";
  }
}

/**
 * Shows specific poetry card index and triggers lighting change (moon phase)
 */
function showVerse(index) {
  // Clamp boundary index
  if (index < 0) index = dom.verseCards.length - 1;
  if (index >= dom.verseCards.length) index = 0;
  
  STATE.currentVerseIndex = index;
  
  // Update Cards display classes
  dom.verseCards.forEach((card, idx) => {
    if (idx === index) {
      card.classList.add('active');
    } else {
      card.classList.remove('active');
    }
  });
  
  // Update Dots
  dom.phaseDots.forEach((dot, idx) => {
    if (idx === index) {
      dot.classList.add('active');
    } else {
      dot.classList.remove('active');
    }
  });
  
  // Trigger light source repositioning (Phase Shadowing animation)
  targetLightAngle = PHASE_ANGLES[index];
  
  // Update Footer Label
  dom.phaseLbl.textContent = PHASE_LABELS[index];
}

/**
 * Triggers interactive opening animation of the love letter
 */
function openEnvelope() {
  const flap = document.querySelector('.envelope-flap');
  const seal = document.getElementById('wax-seal');
  
  // 1. Break wax seal & pop flap open
  seal.style.transform = 'scale(0.0) rotate(-45deg)';
  
  // Wait for seal pop, then fold flap up
  setTimeout(() => {
    dom.envelope.style.transform = 'translateY(150px) scale(0.8) rotateX(15deg)';
    dom.envelope.style.opacity = '0';
    
    // Slide envelope out and reveal letter card
    setTimeout(() => {
      dom.envelope.style.display = 'none';
      dom.letterCard.classList.add('open');
      
      // Zoom camera closer into the letter background
      if (window.innerWidth < 480) {
        targetCameraZ = 6.5;
        targetCameraY = -0.3;
      } else {
        targetCameraZ = 5.0;
        targetCameraY = 0;
        targetCameraX = 1.3;
      }
    }, 450);
  }, 350);
}

/**
 * Closes the letter card and returns back to poetry carousel
 */
function closeLetter() {
  dom.letterCard.classList.remove('open');
  changeScreen('poetry');
}

/* -------------------------------------------------------------
 * 4. EVENT LISTENERS SETUP
 * ------------------------------------------------------------- */
function setupEvents() {
  // Audio Play toggle
  dom.audioBtn.addEventListener('click', toggleAudio);
  
  // Enter button
  dom.enterBtn.addEventListener('click', () => {
    // Initialise audio on user tap (required for iOS Safari block bypass)
    initAudio();
    if (!STATE.audioPlaying) toggleAudio();
    
    changeScreen('poetry');
  });
  
  // Poetry Navigations
  dom.prevBtn.addEventListener('click', () => {
    showVerse(STATE.currentVerseIndex - 1);
  });
  
  dom.nextBtn.addEventListener('click', () => {
    showVerse(STATE.currentVerseIndex + 1);
  });
  
  // Direct dot tapping
  dom.phaseDots.forEach((dot, idx) => {
    dot.addEventListener('click', () => {
      showVerse(idx);
    });
  });
  
  // Proceed to letter screen
  dom.toLetterBtn.addEventListener('click', () => {
    changeScreen('letter');
  });
  
  // Letter interactions
  dom.envelope.addEventListener('click', openEnvelope);
  dom.closeLetterBtn.addEventListener('click', closeLetter);
  
  dom.restartBtn.addEventListener('click', () => {
    changeScreen('intro');
  });
}

// Initialize Application
window.addEventListener('DOMContentLoaded', () => {
  initThree();
  setupEvents();
  
  // Adapt dynamic sizes on start
  onWindowResize();
});
