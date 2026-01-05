// Global variables
let map;
let routeCoordinates = [];
let routePolyline;
let animatedPolyline;
let currentMarker;
let startMarker;
let endMarker;
let animationIndex = 0;
let isPlaying = false;
let animationSpeed = 100; // Will be dynamically calculated
let animationInterval;
let totalDistance = 0;
let followMode = false;
let currentTileLayer;
let timeMode = false; // false = smooth animation, true = realistic time-based
let processedCoordinates = []; // For smooth animation mode

// Photo Journey Mode Variables
let currentMode = 'gpx'; // 'gpx' or 'photo'
let uploadedPhotos = []; // Array of {file, dataUrl, lat, lng, timestamp, name}
let photoLocations = []; // Clustered locations with photos
let customStartLocation = null; // {lat, lng}
let customEndLocation = null; // {lat, lng}
let isPickingLocation = null; // 'start', 'end', or null
let photoMarkers = []; // Leaflet markers for photo locations
let photoAnimationData = null; // Processed data for photo animation
let currentPhotoLocationIndex = 0;
let photoPopupVisible = false;
let photoAnimationPhase = 'idle'; // 'idle', 'traveling', 'showing_photos'

// Map tile providers (all free, no API key required)
const tileLayers = {
  streets: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors',
    maxZoom: 19
  }),
  satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    attribution: '© Esri, Maxar, GeoEye, Earthstar Geographics',
    maxZoom: 19
  }),
  topo: L.tileLayer('https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}', {
    attribution: '© USGS National Map',
    maxZoom: 16
  }),
  cycle: L.tileLayer('https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png', {
    attribution: 'Map data: © OpenStreetMap contributors | Map style: © CyclOSM',
    maxZoom: 20
  })
};

// Initialize the map
function initMap() {
  map = L.map('map', {
    zoomControl: false // Disable default zoom control to reposition it
  }).setView([37.5629, -122.5126], 13);

  // Add zoom control to top-right
  L.control.zoom({
    position: 'topright'
  }).addTo(map);

  // Start with street map
  currentTileLayer = tileLayers.streets;
  currentTileLayer.addTo(map);

  // Load the default GPX file automatically
  loadDefaultGPX();
}

// Set map style
function setMapStyle(style) {
  // Remove current layer
  if (currentTileLayer) {
    map.removeLayer(currentTileLayer);
  }

  // Add new layer
  currentTileLayer = tileLayers[style];
  currentTileLayer.addTo(map);

  // Update button states
  document.querySelectorAll('.view-btn').forEach(btn => btn.classList.remove('active'));
  document.getElementById(style + 'View').classList.add('active');
}

// Load the default GPX file
async function loadDefaultGPX() {
  try {
    const response = await fetch('sample.gpx');
    const text = await response.text();
    parseGPX(text);
    updateFilename('sample.gpx');
  } catch (error) {
    console.error('Error loading default GPX file:', error);
    document.getElementById('loading').classList.add('hidden');
  }
}

// Parse GPX file
function parseGPX(gpxText) {
  const parser = new DOMParser();
  const gpxDoc = parser.parseFromString(gpxText, 'text/xml');

  // Extract track points
  const trkpts = gpxDoc.getElementsByTagName('trkpt');
  routeCoordinates = [];

  for (let i = 0; i < trkpts.length; i++) {
    const lat = parseFloat(trkpts[i].getAttribute('lat'));
    const lon = parseFloat(trkpts[i].getAttribute('lon'));

    // Get elevation if available
    const eleNode = trkpts[i].getElementsByTagName('ele')[0];
    const elevation = eleNode ? parseFloat(eleNode.textContent) : 0;

    // Get time if available
    const timeNode = trkpts[i].getElementsByTagName('time')[0];
    const time = timeNode ? new Date(timeNode.textContent) : null;

    routeCoordinates.push({
      lat: lat,
      lng: lon,
      elevation: elevation,
      time: time
    });
  }

  if (routeCoordinates.length > 0) {
    processRouteForAnimation();
    displayRoute();
    calculateStats();
    calculateOptimalSpeed();
    document.getElementById('loading').classList.add('hidden');
  }
}

// Process route coordinates for smooth animation
function processRouteForAnimation() {
  processedCoordinates = [];

  if (!timeMode) {
    // Smooth mode: Intelligent clustering with dynamic radius
    if (routeCoordinates.length === 0) return;

    // Calculate dynamic cluster radius based on route characteristics
    const distances = [];
    for (let i = 1; i < routeCoordinates.length; i++) {
      const dist = calculateDistance(
        routeCoordinates[i - 1].lat,
        routeCoordinates[i - 1].lng,
        routeCoordinates[i].lat,
        routeCoordinates[i].lng
      );
      distances.push(dist);
    }

    // Sort to find median distance
    const sortedDist = [...distances].sort((a, b) => a - b);
    const medianDist = sortedDist[Math.floor(sortedDist.length / 2)];

    // Dynamic cluster radius: 3x median distance or 5 meters, whichever is larger
    // This adapts to the GPS accuracy and movement patterns
    const clusterRadius = Math.max(5, medianDist * 3);

    console.log(`Clustering with radius: ${clusterRadius.toFixed(1)} meters (median dist: ${medianDist.toFixed(2)}m)`);

    // Perform intelligent clustering
    let clusteredPoints = [];
    let currentCluster = [routeCoordinates[0]];

    for (let i = 1; i < routeCoordinates.length; i++) {
      const point = routeCoordinates[i];
      const clusterCenter = getClusterCenter(currentCluster);

      const distFromCluster = calculateDistance(
        clusterCenter.lat,
        clusterCenter.lng,
        point.lat,
        point.lng
      );

      if (distFromCluster <= clusterRadius) {
        // Add to current cluster
        currentCluster.push(point);
      } else {
        // Start new cluster
        clusteredPoints.push(getClusterCenter(currentCluster));
        currentCluster = [point];
      }
    }

    // Don't forget the last cluster
    if (currentCluster.length > 0) {
      clusteredPoints.push(getClusterCenter(currentCluster));
    }

    // Apply smoothing to clustered points
    processedCoordinates = smoothPath(clusteredPoints);

    console.log(`Smooth mode: Reduced ${routeCoordinates.length} points to ${clusteredPoints.length} clusters, smoothed to ${processedCoordinates.length} points`);
  } else {
    // Realistic mode: Keep all points including duplicates for time-accurate animation
    processedCoordinates = [...routeCoordinates];
    console.log(`Realistic mode: Using all ${routeCoordinates.length} points with time delays`);
  }
}

// Get the center point of a cluster (average position)
function getClusterCenter(cluster) {
  if (cluster.length === 0) return null;

  let sumLat = 0, sumLng = 0, sumEle = 0;
  let validElevations = 0;

  for (let point of cluster) {
    sumLat += point.lat;
    sumLng += point.lng;
    if (point.elevation) {
      sumEle += point.elevation;
      validElevations++;
    }
  }

  // Use the time from the middle point of the cluster
  const middleIndex = Math.floor(cluster.length / 2);

  return {
    lat: sumLat / cluster.length,
    lng: sumLng / cluster.length,
    elevation: validElevations > 0 ? sumEle / validElevations : 0,
    time: cluster[middleIndex].time
  };
}

// Smooth the path using cubic spline interpolation for natural curves
function smoothPath(points) {
  if (points.length <= 2) return points;

  const smoothed = [];
  const interpolationFactor = 3; // Add this many interpolated points between each pair

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    // Add the current point
    smoothed.push(p1);

    // Interpolate between p1 and p2
    for (let t = 1; t <= interpolationFactor; t++) {
      const ratio = t / (interpolationFactor + 1);
      const interpolated = catmullRomInterpolate(p0, p1, p2, p3, ratio);
      smoothed.push(interpolated);
    }
  }

  // Add the last point
  smoothed.push(points[points.length - 1]);

  return smoothed;
}

// Catmull-Rom spline interpolation for smooth curves
function catmullRomInterpolate(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;

  const v0 = (p2.lat - p0.lat) * 0.5;
  const v1 = (p3.lat - p1.lat) * 0.5;

  const lat = p1.lat +
    v0 * t +
    (3 * (p2.lat - p1.lat) - 2 * v0 - v1) * t2 +
    (2 * (p1.lat - p2.lat) + v0 + v1) * t3;

  const v0lng = (p2.lng - p0.lng) * 0.5;
  const v1lng = (p3.lng - p1.lng) * 0.5;

  const lng = p1.lng +
    v0lng * t +
    (3 * (p2.lng - p1.lng) - 2 * v0lng - v1lng) * t2 +
    (2 * (p1.lng - p2.lng) + v0lng + v1lng) * t3;

  // Linear interpolation for elevation
  const elevation = p1.elevation + (p2.elevation - p1.elevation) * t;

  return {
    lat: lat,
    lng: lng,
    elevation: elevation,
    time: p1.time // Keep time from original point
  };
}

// Display the complete route on map
function displayRoute() {
  // Clear existing route if any
  if (routePolyline) map.removeLayer(routePolyline);
  if (animatedPolyline) map.removeLayer(animatedPolyline);
  if (currentMarker) map.removeLayer(currentMarker);
  if (startMarker) map.removeLayer(startMarker);
  if (endMarker) map.removeLayer(endMarker);

  // Create the full route polyline
  const latlngs = routeCoordinates.map(coord => [coord.lat, coord.lng]);

  // Draw the complete route in gray
  routePolyline = L.polyline(latlngs, {
    color: '#999',
    weight: 4,
    opacity: 0.5
  }).addTo(map);

  // Create animated polyline (initially empty)
  animatedPolyline = L.polyline([], {
    color: '#667eea',
    weight: 5,
    opacity: 0.8
  }).addTo(map);

  // Add start marker
  startMarker = L.marker([routeCoordinates[0].lat, routeCoordinates[0].lng], {
    icon: L.divIcon({
      html: '<div class="start-label">START</div>',
      className: 'custom-div-icon',
      iconSize: [60, 30],
      iconAnchor: [30, 15]
    })
  }).addTo(map);

  // Add end marker
  const lastPoint = routeCoordinates[routeCoordinates.length - 1];
  endMarker = L.marker([lastPoint.lat, lastPoint.lng], {
    icon: L.divIcon({
      html: '<div class="end-label">END</div>',
      className: 'custom-div-icon',
      iconSize: [50, 30],
      iconAnchor: [25, 15]
    })
  }).addTo(map);

  // Create current position marker with pulse effect
  currentMarker = L.marker([routeCoordinates[0].lat, routeCoordinates[0].lng], {
    icon: L.divIcon({
      html: '<div class="pulse-marker"></div>',
      className: 'custom-div-icon',
      iconSize: [20, 20],
      iconAnchor: [10, 10]
    })
  }).addTo(map);

  // Fit map to route bounds
  map.fitBounds(routePolyline.getBounds(), { padding: [50, 50] });
}

// Calculate route statistics
function calculateStats() {
  totalDistance = 0;
  let totalTime = 0;

  for (let i = 1; i < routeCoordinates.length; i++) {
    const dist = calculateDistance(
      routeCoordinates[i - 1].lat,
      routeCoordinates[i - 1].lng,
      routeCoordinates[i].lat,
      routeCoordinates[i].lng
    );
    totalDistance += dist;
  }

  // Calculate duration if timestamps are available
  if (routeCoordinates[0].time && routeCoordinates[routeCoordinates.length - 1].time) {
    totalTime = (routeCoordinates[routeCoordinates.length - 1].time - routeCoordinates[0].time) / 1000;
  }

  const distanceText = (totalDistance / 1000).toFixed(2) + ' km';

  // Update info panel
  document.getElementById('distance').textContent = distanceText;
  document.getElementById('duration').textContent = formatTime(totalTime);
  document.getElementById('points').textContent = routeCoordinates.length;

  // Update mobile info
  const mobileDistanceEl = document.getElementById('mobileDistance');
  if (mobileDistanceEl) mobileDistanceEl.textContent = distanceText;
  const mobileDurationEl = document.getElementById('mobileDuration');
  if (mobileDurationEl) mobileDurationEl.textContent = formatTime(totalTime);
}

// Calculate optimal animation speed for ~30 seconds
function calculateOptimalSpeed() {
  const numPoints = timeMode ? routeCoordinates.length : processedCoordinates.length;
  if (numPoints <= 0) return;

  // Aim for ~30 seconds animation: ~60 frames per second
  // We'll adjust how many points to draw per frame based on this
  const targetDuration = 30; // seconds
  const framesPerSecond = 60;
  const totalFrames = targetDuration * framesPerSecond;

  // Calculate points per frame by dividing total points by total frames
  // Then map to our speed scale (1-1000)
  const pointsPerFrame = Math.max(1, Math.ceil(numPoints / totalFrames));
  let optimalSpeed = Math.floor(pointsPerFrame * 50);

  // Clamp between 1 and 1000
  optimalSpeed = Math.max(1, Math.min(1000, optimalSpeed));

  // Set the calculated speed
  animationSpeed = optimalSpeed;
  document.getElementById('speedSlider').value = animationSpeed;
  document.getElementById('speedValue').textContent = animationSpeed + 'x';

  console.log(`Route has ${numPoints} points. Setting speed to ${animationSpeed}x for ~30 second animation`);
}

// Calculate distance between two points using Haversine formula
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const φ1 = lat1 * Math.PI / 180;
  const φ2 = lat2 * Math.PI / 180;
  const Δφ = (lat2 - lat1) * Math.PI / 180;
  const Δλ = (lon2 - lon1) * Math.PI / 180;

  const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) *
    Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

// Format time
function formatTime(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  } else {
    return `${minutes}:${secs.toString().padStart(2, '0')}`;
  }
}

// Toggle animation
function toggleAnimation() {
  if (isPlaying) {
    pauseAnimation();
  } else {
    // Check if animation has completed and needs reset
    const animationData = timeMode ? routeCoordinates : processedCoordinates;
    if (animationIndex >= animationData.length) {
      // Reset for replay
      animationIndex = 0;
      animatedPolyline.setLatLngs([]);
      currentMarker.setLatLng([animationData[0].lat, animationData[0].lng]);
      document.getElementById('progress').textContent = '0%';
      document.getElementById('elevation').textContent = Math.round(animationData[0].elevation || 0) + ' m';
    }
    startAnimation();
  }
}

// Start animation
function startAnimation() {
  isPlaying = true;
  document.getElementById('playIcon').innerHTML = `
                <svg class="play-icon-svg" viewBox="0 0 24 24">
                    <rect x="6" y="4" width="4" height="16"/>
                    <rect x="14" y="4" width="4" height="16"/>
                </svg>
            `;
  document.getElementById('playText').textContent = 'Pause';

  // Calculate frame interval - faster speeds mean more points per frame
  const pointsPerFrame = Math.max(1, Math.floor(animationSpeed / 50));
  const frameInterval = Math.max(10, Math.floor(500 / animationSpeed));

  animationInterval = setInterval(() => {
    const animationData = timeMode ? routeCoordinates : processedCoordinates;

    if (animationIndex < animationData.length) {
      // Build the animated trail path
      let displayPath;

      if (!timeMode) {
        // In smooth mode, show the smoothed path up to current point
        displayPath = processedCoordinates.slice(0, animationIndex + 1).map(coord => [coord.lat, coord.lng]);
      } else {
        // In realistic mode, show all original points up to current index
        displayPath = routeCoordinates.slice(0, animationIndex + 1).map(coord => [coord.lat, coord.lng]);
      }

      animatedPolyline.setLatLngs(displayPath);

      // Update current position marker
      currentMarker.setLatLng([animationData[animationIndex].lat, animationData[animationIndex].lng]);

      // Update progress and elevation
      const progress = Math.round((animationIndex / (animationData.length - 1)) * 100);
      document.getElementById('progress').textContent = progress + '%';
      document.getElementById('elevation').textContent = Math.round(animationData[animationIndex].elevation || 0) + ' m';

      // Update mobile progress
      const mobileProgressEl = document.getElementById('mobileProgress');
      if (mobileProgressEl) {
        mobileProgressEl.textContent = progress + '%';
      }

      // Follow mode
      if (followMode && animationIndex % 10 === 0) {
        map.panTo([animationData[animationIndex].lat, animationData[animationIndex].lng]);
      }

      // Increment index for next frame (with speed multiplier)
      animationIndex = Math.min(animationIndex + pointsPerFrame, animationData.length);

      // Check if we've reached the end
      if (animationIndex >= animationData.length) {
        // Show final state
        const lastPoint = animationData[animationData.length - 1];
        currentMarker.setLatLng([lastPoint.lat, lastPoint.lng]);

        if (!timeMode) {
          displayPath = processedCoordinates.map(coord => [coord.lat, coord.lng]);
        } else {
          displayPath = routeCoordinates.map(coord => [coord.lat, coord.lng]);
        }
        animatedPolyline.setLatLngs(displayPath);

        document.getElementById('progress').textContent = '100%';
        document.getElementById('elevation').textContent = Math.round(lastPoint.elevation || 0) + ' m';

        // Animation complete - pause and reset button
        pauseAnimation();
        animationIndex = animationData.length; // Mark as complete for replay
      }
    }
  }, frameInterval);
}

// Pause animation
function pauseAnimation() {
  isPlaying = false;
  document.getElementById('playIcon').innerHTML = `
                <svg class="play-icon-svg" viewBox="0 0 24 24">
                    <path d="M8 5v14l11-7z"/>
                </svg>
            `;
  document.getElementById('playText').textContent = 'Play';

  if (animationInterval) {
    clearInterval(animationInterval);
  }
}

// Reset animation
function resetAnimation() {
  pauseAnimation();
  animationIndex = 0;

  // Clear animated polyline
  animatedPolyline.setLatLngs([]);

  // Reset marker position
  currentMarker.setLatLng([routeCoordinates[0].lat, routeCoordinates[0].lng]);

  // Reset progress
  document.getElementById('progress').textContent = '0%';
  const mobileProgressEl = document.getElementById('mobileProgress');
  if (mobileProgressEl) mobileProgressEl.textContent = '0%';
  document.getElementById('elevation').textContent = '0 m';

  // Fit map to route bounds
  map.fitBounds(routePolyline.getBounds(), { padding: [50, 50] });
}

// Toggle follow mode
function toggleFollowMode() {
  followMode = !followMode;
  const btn = document.getElementById('followBtn');
  if (btn) btn.classList.toggle('active-toggle', followMode);
  document.getElementById('followText').textContent = followMode ? 'Following' : 'Follow';
}

// Toggle time mode
function toggleTimeMode() {
  timeMode = !timeMode;
  const btn = document.getElementById('timeModeBtn');
  if (btn) btn.classList.toggle('active-toggle', timeMode);
  document.getElementById('timeModeText').textContent = timeMode ? 'Realistic' : 'Smooth';

  // Reprocess coordinates for new mode
  processRouteForAnimation();

  // Recalculate optimal speed for new mode
  calculateOptimalSpeed();

  // Reset animation to apply new mode
  if (isPlaying) {
    pauseAnimation();
  }
  resetAnimation();

  // Show info about the mode change
  const modeInfo = timeMode ?
    `Realistic mode: Animation will show actual time spent at each location (${routeCoordinates.length} points)` :
    `Smooth mode: Animation flows continuously without pauses (${processedCoordinates.length} unique points)`;
  console.log(modeInfo);
}

// Update filename display
function updateFilename(filename) {
  document.getElementById('filenameDisplay').textContent = filename;
}

// Handle file upload
function handleFileUpload(event) {
  const file = event.target.files[0];
  if (file && file.name.toLowerCase().endsWith('.gpx')) {
    updateFilename(file.name);
    const reader = new FileReader();
    reader.onload = function (e) {
      parseGPX(e.target.result);
      processRouteForAnimation();
      calculateOptimalSpeed();
      resetAnimation();
    };
    reader.readAsText(file);
  }
}

// Check if mobile and show/hide appropriate UI
function checkMobileView() {
  // Visibility handled via CSS media queries in app.css

  // Check MediaRecorder support and show/hide export button
  checkExportSupport();
}

// Check if video export is supported in the current browser
function checkExportSupport() {
  const exportBtn = document.getElementById('openExportBtn');
  if (!exportBtn) return;

  // Check for MediaRecorder support
  const isSupported = typeof MediaRecorder !== 'undefined';

  if (!isSupported) {
    // Hide export button if not supported
    exportBtn.style.display = 'none';
    console.warn('MediaRecorder not supported - export button hidden');
  } else {
    // Show export button and add browser info
    exportBtn.style.display = 'block';

    // Log browser capabilities
    const userAgent = navigator.userAgent;
    const isIOS = /iPad|iPhone|iPod/.test(userAgent) && !window.MSStream;
    const isSafari = /^((?!chrome|android).)*safari/i.test(userAgent);
    const isChrome = /Chrome/.test(userAgent) && /Google Inc/.test(navigator.vendor);
    const isFirefox = /Firefox/.test(userAgent);

    console.log('Browser Export Capabilities:');
    console.log(`- MediaRecorder: ${isSupported ? 'Supported' : 'Not Supported'}`);
    console.log(`- Browser: ${isIOS ? 'iOS ' : ''}${isSafari ? 'Safari' : isChrome ? 'Chrome' : isFirefox ? 'Firefox' : 'Other'}`);

    // Check codec support
    if (MediaRecorder.isTypeSupported) {
      const codecs = [
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
        'video/mp4',
      ];
      const supportedCodecs = codecs.filter(c => MediaRecorder.isTypeSupported(c));
      console.log(`- Supported codecs: ${supportedCodecs.join(', ') || 'Default only'}`);
    }

    // iOS-specific warning
    if (isIOS && isSafari) {
      console.log('⚠️ iOS Safari detected - MediaRecorder requires iOS 14.3+');
    }
  }
}

// Event listeners
document.addEventListener('DOMContentLoaded', function () {
  initMap();
  checkMobileView();

  // Handle window resize
  window.addEventListener('resize', checkMobileView);

  // Speed slider
  document.getElementById('speedSlider').addEventListener('input', function (e) {
    animationSpeed = parseInt(e.target.value);
    document.getElementById('speedValue').textContent = animationSpeed + 'x';

    // If playing, restart with new speed
    if (isPlaying) {
      pauseAnimation();
      startAnimation();
    }
  });

  // File upload
  document.getElementById('gpxFile').addEventListener('change', handleFileUpload);

  // Click handlers (migrated from inline attributes)
  const playBtn = document.getElementById('playBtn');
  if (playBtn) playBtn.addEventListener('click', toggleAnimation);
  const resetBtn = document.getElementById('resetBtn');
  if (resetBtn) resetBtn.addEventListener('click', resetAnimation);
  const followBtn = document.getElementById('followBtn');
  if (followBtn) followBtn.addEventListener('click', toggleFollowMode);
  const timeModeBtn = document.getElementById('timeModeBtn');
  if (timeModeBtn) timeModeBtn.addEventListener('click', toggleTimeMode);

  const streetBtn = document.getElementById('streetView');
  if (streetBtn) streetBtn.addEventListener('click', () => setMapStyle('streets'));
  const satBtn = document.getElementById('satelliteView');
  if (satBtn) satBtn.addEventListener('click', () => setMapStyle('satellite'));
  const topoBtn = document.getElementById('topoView');
  if (topoBtn) topoBtn.addEventListener('click', () => setMapStyle('topo'));
  const cycleBtn = document.getElementById('cycleView');
  if (cycleBtn) cycleBtn.addEventListener('click', () => setMapStyle('cycle'));

  // Ensure toggles reflect initial state (CSP-safe)
  const followBtnEl = document.getElementById('followBtn');
  if (followBtnEl) followBtnEl.classList.toggle('active-toggle', followMode);
  const timeModeBtnEl = document.getElementById('timeModeBtn');
  if (timeModeBtnEl) timeModeBtnEl.classList.toggle('active-toggle', timeMode);

  // Export modal events
  const openExportBtn = document.getElementById('openExportBtn');
  const exportModal = document.getElementById('exportModal');
  const startExportBtn = document.getElementById('startExportBtn');
  const cancelExportBtn = document.getElementById('cancelExportBtn');

  function openExportModal() {
    // Preselect current background based on active view button
    const bgSelect = document.getElementById('exportBackgroundSelect');
    if (bgSelect) {
      const current = (document.querySelector('.view-controls .view-btn.active') || {}).id || 'streetView';
      const mapKey = current.replace('View','');
      if ([...bgSelect.options].some(o => o.value === mapKey)) bgSelect.value = mapKey;
    }
    if (exportModal) exportModal.classList.remove('is-hidden');
    setExportStatus('');
  }
  function closeExportModal() {
    if (exportModal) exportModal.classList.add('is-hidden');
  }

  if (openExportBtn) openExportBtn.addEventListener('click', openExportModal);
  if (cancelExportBtn) cancelExportBtn.addEventListener('click', closeExportModal);
  if (startExportBtn) startExportBtn.addEventListener('click', async () => {
    try {
      startExportBtn.disabled = true;
      setExportStatus('Preparing export...');
      await exportAnimation();
    } catch (e) {
      console.error(e);
      setExportStatus('Export failed. See console for details.');
      const closeInOverlay = document.querySelector('.export-overlay .export-overlay-ui button');
      if (closeInOverlay) closeInOverlay.style.display = 'inline-block';
    } finally {
      startExportBtn.disabled = false;
    }
  });
});

function setExportStatus(text) {
  const overlayStatus = document.querySelector('.export-overlay .export-overlay-ui .status');
  if (overlayStatus) overlayStatus.textContent = text || '';
  const el = document.getElementById('exportStatus');
  if (el) el.textContent = text || '';
}

// --- Export Logic (WebM 30s, 720p, static viewport) ---
async function exportAnimation() {
  console.log('Starting video export...');

  if (!routeCoordinates || routeCoordinates.length < 2) {
    throw new Error('No route loaded');
  }

  // Check MediaRecorder support with better error messages
  if (typeof MediaRecorder === 'undefined') {
    const msg = 'MediaRecorder is not supported in this browser. Please use Chrome, Firefox, or Safari 14.1+';
    console.error(msg);
    throw new Error(msg);
  }

  const bgEl = document.getElementById('exportBackgroundSelect') || document.getElementById('exportBackground');
  const orEl = document.getElementById('exportOrientationSelect') || document.getElementById('exportOrientation');
  const background = bgEl ? bgEl.value : 'streets';
  const orientation = orEl ? orEl.value : 'landscape';

  const width = orientation === 'portrait' ? 720 : 1280;
  const height = orientation === 'portrait' ? 1280 : 720;
  const fps = 30;
  const durationMs = 30000;
  const pad = 40; // px padding when fitting bounds

  console.log(`Export settings: ${width}x${height}, ${fps}fps, ${durationMs}ms, background: ${background}`);

  // Build overlay and canvas in DOM (visible)
  const { overlay, canvas, ctx, overlayStatusEl, closeBtn } = createExportOverlay(width, height);

  // Background buffer canvas to avoid redrawing tiles each frame
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = width;
  bgCanvas.height = height;
  const bg = bgCanvas.getContext('2d');

  // Fit bounds to get center + zoom
  const bounds = getRouteBounds(routeCoordinates);
  const fit = computeViewport(bounds, width, height, pad);
  const { center, zoom } = fit;

  console.log(`Viewport: center=${center.lat},${center.lng}, zoom=${zoom}`);

  // Precompute pixel positions for the chosen zoom
  const animationData = timeMode ? routeCoordinates : processedCoordinates;
  const pxPoints = animationData.map(p => latLngToPoint(p.lat, p.lng, zoom));

  // Draw background tiles once with CORS support
  setExportStatus('Loading tiles...');
  try {
    await drawTiles(bg, background, center, zoom, width, height);
    console.log('Tiles loaded successfully');
  } catch (error) {
    console.error('Error loading tiles:', error);
    setExportStatus('Warning: Some tiles may not have loaded properly');
  }

  // Optionally draw full route in gray on background
  bg.save();
  bg.lineWidth = 3;
  bg.strokeStyle = 'rgba(153,153,153,0.5)';
  bg.beginPath();
  for (let i = 0; i < pxPoints.length; i++) {
    const pt = canvasPoint(pxPoints[i], center, zoom, width, height);
    if (i === 0) bg.moveTo(pt.x, pt.y); else bg.lineTo(pt.x, pt.y);
  }
  bg.stroke();
  bg.restore();

  // Enhanced mime type detection with more fallbacks
  const mimeType = selectSupportedMime([
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4;codecs=h264',
    'video/mp4',
    'video/x-matroska;codecs=avc1'
  ]);

  console.log(`Selected MIME type: ${mimeType || 'default'}`);

  // Prepare recorder with enhanced error handling
  let stream;
  try {
    stream = canvas.captureStream(fps);
    if (!stream || stream.getTracks().length === 0) {
      throw new Error('Failed to capture canvas stream');
    }
    console.log(`Canvas stream created with ${stream.getTracks().length} tracks`);
  } catch (error) {
    console.error('Failed to capture canvas stream:', error);
    throw new Error('Failed to initialize video capture. The canvas may be tainted by cross-origin content.');
  }

  // Create MediaRecorder with error handling
  let recorder;
  try {
    const recorderOptions = {
      mimeType: mimeType,
      videoBitsPerSecond: 2500000 // 2.5 Mbps for better quality
    };

    if (mimeType) {
      recorder = new MediaRecorder(stream, recorderOptions);
    } else {
      // Fallback without specific mime type
      recorder = new MediaRecorder(stream);
    }

    console.log(`MediaRecorder created with state: ${recorder.state}`);
  } catch (error) {
    console.error('Failed to create MediaRecorder:', error);
    throw new Error('Failed to create MediaRecorder. Please try a different browser.');
  }

  const chunks = [];
  let totalDataSize = 0;

  // Enhanced data collection
  recorder.ondataavailable = e => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
      totalDataSize += e.data.size;
      console.log(`Data chunk received: ${e.data.size} bytes (total: ${totalDataSize} bytes)`);
    } else {
      console.warn('Empty data chunk received');
    }
  };

  // Error handling
  recorder.onerror = e => {
    console.error('MediaRecorder error:', e);
    setExportStatus('Recording error occurred');
  };

  const recorded = new Promise((resolve, reject) => {
    recorder.onstop = () => {
      console.log(`Recording stopped. Total chunks: ${chunks.length}, Total size: ${totalDataSize} bytes`);
      resolve();
    };
    recorder.onerror = reject;
  });

  // Draw first frame at t=0 to guarantee data
  renderFrame(0);

  // Start recording with error handling
  try {
    setExportStatus('Recording 0%...');
    recorder.start(100); // Request data every 100ms for more consistent chunks
    console.log('Recording started');
  } catch (error) {
    console.error('Failed to start recording:', error);
    throw new Error('Failed to start recording');
  }

  const start = performance.now();

  function renderFrame(t) {
    const idx = Math.max(1, Math.floor(t * (pxPoints.length - 1)));
    // Draw background snapshot
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(bgCanvas, 0, 0);
    // Draw animated trail and marker
    ctx.save();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#667eea';
    ctx.beginPath();
    for (let i = 0; i <= idx; i++) {
      const pt = canvasPoint(pxPoints[i], center, zoom, width, height);
      if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();
    const cur = canvasPoint(pxPoints[idx], center, zoom, width, height);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cur.x, cur.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#667eea';
    ctx.beginPath();
    ctx.arc(cur.x, cur.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function frame(now) {
    const elapsed = now - start;
    const t = Math.min(1, elapsed / durationMs);
    renderFrame(t);

    const pct = Math.round(t * 100);
    setExportStatus(`Recording ${pct}%...`);

    if (elapsed < durationMs) {
      requestAnimationFrame(frame);
    } else {
      try { recorder.requestData && recorder.requestData(); } catch (e) {}
      recorder.stop();
    }
  }
  requestAnimationFrame(frame);

  await recorded;

  // Validate recording data
  if (chunks.length === 0) {
    console.error('No video chunks were recorded');
    throw new Error('Recording failed: No data was captured');
  }

  if (totalDataSize === 0) {
    console.error('Video chunks have zero total size');
    throw new Error('Recording failed: Video has zero size');
  }

  const type = mimeType || 'video/webm';
  const blob = new Blob(chunks.filter(Boolean), { type });

  console.log(`Creating blob: ${chunks.length} chunks, type: ${type}, blob size: ${blob.size} bytes`);

  if (blob.size === 0) {
    console.error('Generated blob has size 0');
    throw new Error('Recording failed: Generated video file is empty');
  }

  // Generate filename
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const extension = type.includes('mp4') ? 'mp4' : 'webm';
  const filename = `gpx-animation-${background}-${orientation}-${stamp}.${extension}`;

  console.log(`Export successful: ${filename} (${(blob.size / 1024 / 1024).toFixed(2)} MB)`);

  // Download the blob
  await downloadBlob(blob, filename, overlayStatusEl);

  // Close overlay after successful automatic download
  if (overlay && overlay.dataset.autoDownloaded === 'true') {
    overlay.remove();
  } else if (closeBtn) {
    closeBtn.style.display = 'inline-block';
  }
}

function selectSupportedMime(list) {
  const supported = [];

  // Check each mime type and log support
  for (const m of list) {
    if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) {
      supported.push(m);
      console.log(`✓ Supported: ${m}`);
    } else {
      console.log(`✗ Not supported: ${m}`);
    }
  }

  // Return the first supported type, or null if none supported
  if (supported.length > 0) {
    console.log(`Selected codec: ${supported[0]}`);
    return supported[0];
  }

  console.warn('No preferred codecs supported, will use browser default');
  return null;
}

function getRouteBounds(points) {
  let minLat = Infinity, minLng = Infinity, maxLat = -Infinity, maxLng = -Infinity;
  for (const p of points) {
    if (!p) continue;
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }
  return { minLat, minLng, maxLat, maxLng };
}

function computeViewport(bounds, width, height, pad = 40, maxZoom = 20, minZoom = 1) {
  const z0p1 = projectZ0(bounds.minLat, bounds.minLng);
  const z0p2 = projectZ0(bounds.maxLat, bounds.maxLng);
  const dx0 = Math.abs(z0p2.x - z0p1.x);
  const dy0 = Math.abs(z0p2.y - z0p1.y);
  const availW = Math.max(1, width - 2 * pad);
  const availH = Math.max(1, height - 2 * pad);
  const sx = availW / (dx0 || 1);
  const sy = availH / (dy0 || 1);
  const s = Math.min(sx, sy);
  let zoom = Math.floor(Math.log2(s));
  zoom = Math.max(minZoom, Math.min(maxZoom, isFinite(zoom) ? zoom : minZoom));
  const center = { lat: (bounds.minLat + bounds.maxLat) / 2, lng: (bounds.minLng + bounds.maxLng) / 2 };
  return { center, zoom };
}

function projectZ0(lat, lng) {
  const siny = Math.sin(lat * Math.PI / 180);
  const y = 0.5 - Math.log((1 + Math.min(Math.max(siny, -0.9999), 0.9999)) / (1 - Math.min(Math.max(siny, -0.9999), 0.9999))) / (4 * Math.PI);
  const x = (lng + 180) / 360;
  return { x: x * 256, y: y * 256 }; // z0 uses scale 256
}

function latLngToPoint(lat, lng, zoom) {
  const siny = Math.sin(lat * Math.PI / 180);
  const scale = 256 * Math.pow(2, zoom);
  const x = (lng + 180) / 360 * scale;
  const y = (0.5 - Math.log((1 + Math.min(Math.max(siny, -0.9999), 0.9999)) / (1 - Math.min(Math.max(siny, -0.9999), 0.9999))) / (4 * Math.PI)) * scale;
  return { x, y };
}

function canvasPoint(worldPt, center, zoom, width, height) {
  const c = latLngToPoint(center.lat, center.lng, zoom);
  const dx = worldPt.x - c.x;
  const dy = worldPt.y - c.y;
  return { x: Math.round(width / 2 + dx), y: Math.round(height / 2 + dy) };
}

async function drawTiles(ctx, style, center, zoom, width, height) {
  const n = Math.pow(2, zoom);
  const centerPx = latLngToPoint(center.lat, center.lng, zoom);
  const topLeft = { x: centerPx.x - width / 2, y: centerPx.y - height / 2 };
  const xStart = Math.floor(topLeft.x / 256);
  const yStart = Math.floor(topLeft.y / 256);
  const xEnd = Math.floor((topLeft.x + width) / 256);
  const yEnd = Math.floor((topLeft.y + height) / 256);

  const tasks = [];
  for (let ty = yStart; ty <= yEnd; ty++) {
    if (ty < 0 || ty >= n) continue; // y outside world
    for (let tx = xStart; tx <= xEnd; tx++) {
      const wrapX = ((tx % n) + n) % n;
      const px = tx * 256 - topLeft.x;
      const py = ty * 256 - topLeft.y;
      const url = tileUrl(style, zoom, wrapX, ty);
      tasks.push(drawTile(ctx, url, px, py));
    }
  }
  await Promise.all(tasks);
}

function tileUrl(style, z, x, y) {
  // Use tile servers that are known to work well with CORS
  // Note: Some tile servers may have usage limits
  switch (style) {
    case 'satellite':
      // ArcGIS generally supports CORS
      return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
    case 'topo':
      // USGS topo maps
      return `https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/${z}/${y}/${x}`;
    case 'cycle':
      // CyclOSM tiles - may have CORS issues, but we'll try
      return `https://a.tile-cyclosm.openstreetmap.fr/cyclosm/${z}/${x}/${y}.png`;
    case 'streets':
    default:
      // OpenStreetMap - may have CORS issues depending on the tile server
      // Using the 'a' subdomain for consistency
      return `https://a.tile.openstreetmap.org/${z}/${x}/${y}.png`;
  }
}

function drawTile(ctx, url, dx, dy) {
  return new Promise((resolve, reject) => {
    const img = new Image();

    // Set crossOrigin to enable canvas capture for video export
    // This is CRITICAL for MediaRecorder to work properly
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        ctx.drawImage(img, dx, dy);
        console.log(`Tile loaded: ${url.substring(0, 50)}...`);
        resolve();
      } catch (e) {
        console.error(`Failed to draw tile: ${e.message}`);
        // Draw a placeholder if tile fails
        ctx.fillStyle = '#f0f0f0';
        ctx.fillRect(dx, dy, 256, 256);
        resolve();
      }
    };

    img.onerror = (e) => {
      console.warn(`Failed to load tile: ${url.substring(0, 50)}...`);
      // Draw a placeholder tile on error
      ctx.fillStyle = '#f0f0f0';
      ctx.fillRect(dx, dy, 256, 256);
      ctx.strokeStyle = '#ddd';
      ctx.strokeRect(dx, dy, 256, 256);
      resolve(); // Don't reject, just continue with placeholder
    };

    img.src = url;
  });
}

async function downloadBlob(blob, filename, overlayStatusEl) {
  const url = URL.createObjectURL(blob);
  const supportsDownload = 'download' in HTMLAnchorElement.prototype;
  const status = overlayStatusEl || document.getElementById('exportStatus');

  // Detect iOS
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;

  console.log(`Download method: ${supportsDownload ? 'Direct download' : 'Manual save required'}`);

  if (supportsDownload && !isIOS) {
    // Desktop browsers and Android - direct download
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    // Keep link in DOM briefly to appease some browsers
    document.body.appendChild(a);
    a.click();

    // Small delay before cleanup
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 100);

    setExportStatus('Export complete! Check your Downloads folder.');
    const overlay = document.querySelector('.export-overlay');
    if (overlay) overlay.dataset.autoDownloaded = 'true';
  } else {
    // iOS Safari and browsers without download support
    if (status) {
      status.innerHTML = '';

      // Create a more prominent download link for iOS
      const instructions = document.createElement('div');
      instructions.style.textAlign = 'center';

      const text = document.createElement('p');
      text.textContent = isIOS ?
        'Video ready! Tap below to open, then tap Share → Save Video' :
        'Video ready! Click below to save';
      text.style.marginBottom = '10px';

      const link = document.createElement('a');
      link.href = url;
      link.download = filename; // Still set for browsers that might support it
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = '📥 Download Video';
      link.style.cssText = `
        display: inline-block;
        padding: 10px 20px;
        background: #667eea;
        color: white;
        text-decoration: none;
        border-radius: 5px;
        font-weight: bold;
      `;

      instructions.appendChild(text);
      instructions.appendChild(link);
      status.appendChild(instructions);

      console.log(`Manual download link created for ${filename}`);
    }
  }
}

function createExportOverlay(width, height) {
  // Close modal to avoid layering conflicts
  const modal = document.getElementById('exportModal');
  if (modal) modal.classList.add('is-hidden');

  const overlay = document.createElement('div');
  overlay.className = 'export-overlay';

  const ui = document.createElement('div');
  ui.className = 'export-overlay-ui';
  const statusSpan = document.createElement('span');
  statusSpan.className = 'status';
  statusSpan.textContent = 'Preparing export...';
  const closeBtn = document.createElement('button');
  closeBtn.textContent = 'Close';
  closeBtn.style.display = 'none';
  closeBtn.addEventListener('click', () => {
    overlay.remove();
  });
  ui.appendChild(statusSpan);
  ui.appendChild(closeBtn);

  const canvas = document.createElement('canvas');
  canvas.className = 'export-canvas';
  canvas.width = width;
  canvas.height = height;

  // Scale canvas to fit viewport while preserving aspect ratio
  const vw = window.innerWidth, vh = window.innerHeight;
  const scale = Math.min(vw / width, vh / height);
  canvas.style.width = Math.round(width * scale) + 'px';
  canvas.style.height = Math.round(height * scale) + 'px';

  overlay.appendChild(canvas);
  overlay.appendChild(ui);
  document.body.appendChild(overlay);

  const ctx = canvas.getContext('2d');
  return { overlay, canvas, ctx, overlayStatusEl: statusSpan, closeBtn };
}

// ========== Photo Journey Mode Functions ==========

// Switch between GPX and Photo modes
function switchMode(mode) {
  if (currentMode === mode) return;

  currentMode = mode;

  // Update tab states
  document.querySelectorAll('.mode-tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.mode === mode);
  });

  // Reset any ongoing animation
  if (isPlaying) {
    pauseAnimation();
  }

  // Toggle UI elements
  const gpxFileInput = document.getElementById('gpxFileInput');
  const photoFileInput = document.getElementById('photoFileInput');
  const photoSetupPanel = document.getElementById('photoSetupPanel');
  const filenameDisplay = document.getElementById('filenameDisplay');
  const infoPanel = document.getElementById('infoPanel');
  const timeModeBtn = document.getElementById('timeModeBtn');

  if (mode === 'gpx') {
    gpxFileInput.classList.remove('is-hidden');
    photoFileInput.classList.add('is-hidden');
    photoSetupPanel.classList.add('is-hidden');
    filenameDisplay.classList.remove('is-hidden');
    if (infoPanel) infoPanel.classList.remove('is-hidden');
    if (timeModeBtn) timeModeBtn.classList.remove('is-hidden');

    // Restore GPX display if available
    if (routeCoordinates.length > 0) {
      displayRoute();
    }
    clearPhotoMarkers();
  } else {
    gpxFileInput.classList.add('is-hidden');
    photoFileInput.classList.remove('is-hidden');
    photoSetupPanel.classList.remove('is-hidden');
    filenameDisplay.classList.add('is-hidden');
    if (infoPanel) infoPanel.classList.add('is-hidden');
    if (timeModeBtn) timeModeBtn.classList.add('is-hidden');

    // Clear GPX display
    clearGPXDisplay();

    // Show photo markers if available
    if (uploadedPhotos.length > 0) {
      updatePhotoMarkers();
    }
  }
}

// Clear GPX display elements
function clearGPXDisplay() {
  if (routePolyline) map.removeLayer(routePolyline);
  if (animatedPolyline) map.removeLayer(animatedPolyline);
  if (currentMarker) map.removeLayer(currentMarker);
  if (startMarker) map.removeLayer(startMarker);
  if (endMarker) map.removeLayer(endMarker);
}

// Clear photo markers
function clearPhotoMarkers() {
  photoMarkers.forEach(marker => map.removeLayer(marker));
  photoMarkers = [];
}

// Handle photo file upload
async function handlePhotoUpload(event) {
  const files = Array.from(event.target.files);
  if (files.length === 0) return;

  const photoList = document.getElementById('photoList');
  photoList.innerHTML = '<p class="photo-list-empty">Processing photos...</p>';

  const newPhotos = [];

  for (const file of files) {
    try {
      const photoData = await processPhotoFile(file);
      newPhotos.push(photoData);
    } catch (error) {
      console.error(`Error processing ${file.name}:`, error);
    }
  }

  // Add new photos to existing ones
  uploadedPhotos = [...uploadedPhotos, ...newPhotos];

  // Sort by timestamp if available
  uploadedPhotos.sort((a, b) => {
    if (a.timestamp && b.timestamp) {
      return a.timestamp - b.timestamp;
    }
    return 0;
  });

  // Update UI
  renderPhotoList();
  updatePhotoMarkers();
  updateGenerateButton();

  // Fit map to show all photo locations
  fitMapToPhotos();

  // Reset file input
  event.target.value = '';
}

// Process a single photo file
function processPhotoFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = function(e) {
      const dataUrl = e.target.result;

      // Create an image to extract EXIF
      const img = new Image();
      img.onload = function() {
        // Use EXIF.js to extract GPS data
        EXIF.getData(img, function() {
          const lat = EXIF.getTag(this, 'GPSLatitude');
          const latRef = EXIF.getTag(this, 'GPSLatitudeRef');
          const lng = EXIF.getTag(this, 'GPSLongitude');
          const lngRef = EXIF.getTag(this, 'GPSLongitudeRef');
          const dateTimeOriginal = EXIF.getTag(this, 'DateTimeOriginal');

          let latitude = null;
          let longitude = null;
          let timestamp = null;

          // Convert GPS coordinates
          if (lat && lng) {
            latitude = convertDMSToDD(lat, latRef);
            longitude = convertDMSToDD(lng, lngRef);
          }

          // Parse timestamp
          if (dateTimeOriginal) {
            // Format: "YYYY:MM:DD HH:MM:SS"
            const parts = dateTimeOriginal.split(' ');
            if (parts.length === 2) {
              const dateParts = parts[0].split(':');
              const timeParts = parts[1].split(':');
              timestamp = new Date(
                parseInt(dateParts[0]),
                parseInt(dateParts[1]) - 1,
                parseInt(dateParts[2]),
                parseInt(timeParts[0]),
                parseInt(timeParts[1]),
                parseInt(timeParts[2])
              );
            }
          }

          resolve({
            file: file,
            name: file.name,
            dataUrl: dataUrl,
            lat: latitude,
            lng: longitude,
            timestamp: timestamp,
            id: Date.now() + Math.random()
          });
        });
      };

      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = dataUrl;
    };

    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

// Convert DMS (Degrees, Minutes, Seconds) to Decimal Degrees
function convertDMSToDD(dms, ref) {
  if (!dms || dms.length < 3) return null;

  const degrees = dms[0];
  const minutes = dms[1];
  const seconds = dms[2];

  let dd = degrees + (minutes / 60) + (seconds / 3600);

  if (ref === 'S' || ref === 'W') {
    dd = -dd;
  }

  return dd;
}

// Render the photo list UI
function renderPhotoList() {
  const photoList = document.getElementById('photoList');

  if (uploadedPhotos.length === 0) {
    photoList.innerHTML = '<p class="photo-list-empty">No photos uploaded yet. Click "Upload Photos" to add photos with GPS data.</p>';
    return;
  }

  const photosWithGPS = uploadedPhotos.filter(p => p.lat && p.lng);
  const photosWithoutGPS = uploadedPhotos.filter(p => !p.lat || !p.lng);

  let html = '';

  uploadedPhotos.forEach((photo, index) => {
    const hasGPS = photo.lat && photo.lng;
    html += `
      <div class="photo-list-item ${hasGPS ? '' : 'no-gps'}" data-id="${photo.id}">
        <img src="${photo.dataUrl}" alt="${photo.name}" class="photo-list-thumb">
        <div class="photo-list-info">
          <div class="photo-list-name">${photo.name}</div>
          <div class="photo-list-coords ${hasGPS ? '' : 'no-gps'}">
            ${hasGPS ? `${photo.lat.toFixed(4)}, ${photo.lng.toFixed(4)}` : 'No GPS data'}
          </div>
        </div>
        <button class="photo-list-remove" data-index="${index}" title="Remove photo">✕</button>
      </div>
    `;
  });

  photoList.innerHTML = html;

  // Add remove handlers
  photoList.querySelectorAll('.photo-list-remove').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const index = parseInt(btn.dataset.index);
      removePhoto(index);
    });
  });
}

// Remove a photo from the list
function removePhoto(index) {
  uploadedPhotos.splice(index, 1);
  renderPhotoList();
  updatePhotoMarkers();
  updateGenerateButton();
}

// Update photo markers on map
function updatePhotoMarkers() {
  clearPhotoMarkers();

  const photosWithGPS = uploadedPhotos.filter(p => p.lat && p.lng);

  photosWithGPS.forEach((photo, index) => {
    const marker = L.marker([photo.lat, photo.lng], {
      icon: L.divIcon({
        html: `<div class="photo-location-marker">${index + 1}</div>`,
        className: 'custom-div-icon',
        iconSize: [36, 36],
        iconAnchor: [18, 18]
      })
    }).addTo(map);

    // Add popup with thumbnail
    marker.bindPopup(`
      <div style="text-align: center;">
        <img src="${photo.dataUrl}" style="max-width: 150px; max-height: 150px; border-radius: 4px;">
        <div style="margin-top: 5px; font-size: 0.8rem;">${photo.name}</div>
      </div>
    `);

    photoMarkers.push(marker);
  });

  // Also show custom start/end markers
  updateCustomLocationMarkers();
}

// Update custom start/end location markers
function updateCustomLocationMarkers() {
  // Remove existing custom markers
  photoMarkers = photoMarkers.filter(m => {
    if (m._customLocation) {
      map.removeLayer(m);
      return false;
    }
    return true;
  });

  if (customStartLocation) {
    const startM = L.marker([customStartLocation.lat, customStartLocation.lng], {
      icon: L.divIcon({
        html: '<div class="custom-location-marker start"></div>',
        className: 'custom-div-icon',
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      })
    }).addTo(map);
    startM._customLocation = 'start';
    startM.bindPopup('Custom Start Location');
    photoMarkers.push(startM);
  }

  if (customEndLocation) {
    const endM = L.marker([customEndLocation.lat, customEndLocation.lng], {
      icon: L.divIcon({
        html: '<div class="custom-location-marker end"></div>',
        className: 'custom-div-icon',
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      })
    }).addTo(map);
    endM._customLocation = 'end';
    endM.bindPopup('Custom End Location');
    photoMarkers.push(endM);
  }
}

// Fit map to show all photo locations
function fitMapToPhotos() {
  const photosWithGPS = uploadedPhotos.filter(p => p.lat && p.lng);

  if (photosWithGPS.length === 0) return;

  const bounds = L.latLngBounds(
    photosWithGPS.map(p => [p.lat, p.lng])
  );

  // Include custom locations
  if (customStartLocation) {
    bounds.extend([customStartLocation.lat, customStartLocation.lng]);
  }
  if (customEndLocation) {
    bounds.extend([customEndLocation.lat, customEndLocation.lng]);
  }

  map.fitBounds(bounds, { padding: [50, 50] });
}

// Update Generate button state
function updateGenerateButton() {
  const btn = document.getElementById('generatePhotoAnimation');
  const photosWithGPS = uploadedPhotos.filter(p => p.lat && p.lng);
  btn.disabled = photosWithGPS.length < 1;
}

// Start location picking mode
function startLocationPicking(type) {
  isPickingLocation = type;

  const indicator = document.getElementById('locationPickerIndicator');
  const text = document.getElementById('locationPickerText');

  text.textContent = `Click on the map to set ${type} location`;
  indicator.classList.remove('is-hidden');

  // Update button states
  const btn = type === 'start' ? document.getElementById('pickStartBtn') : document.getElementById('pickEndBtn');
  btn.classList.add('picking');

  // Change cursor
  document.getElementById('map').style.cursor = 'crosshair';
}

// Cancel location picking
function cancelLocationPicking() {
  if (!isPickingLocation) return;

  const btn = isPickingLocation === 'start' ? document.getElementById('pickStartBtn') : document.getElementById('pickEndBtn');
  btn.classList.remove('picking');

  isPickingLocation = null;
  document.getElementById('locationPickerIndicator').classList.add('is-hidden');
  document.getElementById('map').style.cursor = '';
}

// Handle map click for location picking
function handleMapClickForLocation(e) {
  if (!isPickingLocation) return;

  const { lat, lng } = e.latlng;

  if (isPickingLocation === 'start') {
    customStartLocation = { lat, lng };
    document.getElementById('startLocationPreview').textContent = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    document.getElementById('startLocationPreview').classList.remove('is-hidden');
  } else {
    customEndLocation = { lat, lng };
    document.getElementById('endLocationPreview').textContent = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    document.getElementById('endLocationPreview').classList.remove('is-hidden');
  }

  updateCustomLocationMarkers();
  cancelLocationPicking();
}

// Cluster photos by location
function clusterPhotosByLocation(photos, radiusMeters) {
  const photosWithGPS = photos.filter(p => p.lat && p.lng);

  if (photosWithGPS.length === 0) return [];

  // Sort by timestamp if available
  const sorted = [...photosWithGPS].sort((a, b) => {
    if (a.timestamp && b.timestamp) {
      return a.timestamp - b.timestamp;
    }
    return 0;
  });

  const clusters = [];
  const used = new Set();

  for (let i = 0; i < sorted.length; i++) {
    if (used.has(i)) continue;

    const photo = sorted[i];
    const cluster = {
      photos: [photo],
      lat: photo.lat,
      lng: photo.lng
    };

    used.add(i);

    // Find nearby photos
    for (let j = i + 1; j < sorted.length; j++) {
      if (used.has(j)) continue;

      const other = sorted[j];
      const dist = calculateDistance(photo.lat, photo.lng, other.lat, other.lng);

      if (dist <= radiusMeters) {
        cluster.photos.push(other);
        used.add(j);
      }
    }

    // Calculate cluster center
    if (cluster.photos.length > 1) {
      let sumLat = 0, sumLng = 0;
      cluster.photos.forEach(p => {
        sumLat += p.lat;
        sumLng += p.lng;
      });
      cluster.lat = sumLat / cluster.photos.length;
      cluster.lng = sumLng / cluster.photos.length;
    }

    clusters.push(cluster);
  }

  return clusters;
}

// Generate photo animation
function generatePhotoAnimation() {
  const radiusMeters = parseInt(document.getElementById('clusterRadius').value);

  // Cluster photos
  photoLocations = clusterPhotosByLocation(uploadedPhotos, radiusMeters);

  if (photoLocations.length === 0) {
    alert('No photos with GPS data to animate.');
    return;
  }

  // Build animation data: list of waypoints
  const waypoints = [];

  // Add custom start if enabled
  if (customStartLocation && document.getElementById('useStartLocation').checked) {
    waypoints.push({
      type: 'start',
      lat: customStartLocation.lat,
      lng: customStartLocation.lng,
      photos: []
    });
  }

  // Add photo locations
  photoLocations.forEach((loc, index) => {
    waypoints.push({
      type: 'photo',
      lat: loc.lat,
      lng: loc.lng,
      photos: loc.photos,
      index: index + 1
    });
  });

  // Add custom end if enabled
  if (customEndLocation && document.getElementById('useEndLocation').checked) {
    waypoints.push({
      type: 'end',
      lat: customEndLocation.lat,
      lng: customEndLocation.lng,
      photos: []
    });
  }

  // Create route coordinates for animation
  routeCoordinates = [];
  processedCoordinates = [];

  // Build path between waypoints with interpolation
  for (let i = 0; i < waypoints.length; i++) {
    const wp = waypoints[i];
    routeCoordinates.push({
      lat: wp.lat,
      lng: wp.lng,
      elevation: 0,
      time: null,
      waypoint: wp
    });

    // Interpolate path to next waypoint
    if (i < waypoints.length - 1) {
      const next = waypoints[i + 1];
      const steps = 20; // Interpolation steps

      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        routeCoordinates.push({
          lat: wp.lat + (next.lat - wp.lat) * t,
          lng: wp.lng + (next.lng - wp.lng) * t,
          elevation: 0,
          time: null,
          waypoint: null
        });
      }
    }
  }

  // Apply smoothing
  processedCoordinates = smoothPath(routeCoordinates);

  // Mark waypoint positions in processed coordinates
  waypoints.forEach((wp, idx) => {
    // Find closest point in processed coordinates
    let minDist = Infinity;
    let minIdx = 0;
    processedCoordinates.forEach((p, i) => {
      const d = calculateDistance(wp.lat, wp.lng, p.lat, p.lng);
      if (d < minDist) {
        minDist = d;
        minIdx = i;
      }
    });
    processedCoordinates[minIdx].waypoint = wp;
  });

  // Store animation data
  photoAnimationData = {
    waypoints: waypoints,
    totalLocations: waypoints.filter(w => w.type === 'photo').length
  };

  // Display route
  displayPhotoRoute();

  // Update stats
  calculatePhotoStats();

  // Reset animation
  animationIndex = 0;
  currentPhotoLocationIndex = 0;

  // Hide setup panel
  document.getElementById('photoSetupPanel').classList.add('is-hidden');

  // Calculate optimal speed
  calculateOptimalSpeed();

  console.log(`Photo animation generated: ${waypoints.length} waypoints, ${processedCoordinates.length} path points`);
}

// Display photo route on map
function displayPhotoRoute() {
  // Clear existing elements
  clearGPXDisplay();
  clearPhotoMarkers();

  // Create route polyline
  const latlngs = processedCoordinates.map(p => [p.lat, p.lng]);

  routePolyline = L.polyline(latlngs, {
    color: '#999',
    weight: 4,
    opacity: 0.5,
    dashArray: '10, 10'
  }).addTo(map);

  // Create animated polyline
  animatedPolyline = L.polyline([], {
    color: '#667eea',
    weight: 5,
    opacity: 0.8
  }).addTo(map);

  // Add waypoint markers
  photoAnimationData.waypoints.forEach((wp, index) => {
    let markerHtml;

    if (wp.type === 'start') {
      markerHtml = '<div class="custom-location-marker start"></div>';
    } else if (wp.type === 'end') {
      markerHtml = '<div class="custom-location-marker end"></div>';
    } else {
      markerHtml = `<div class="photo-location-marker">${wp.index}</div>`;
    }

    const marker = L.marker([wp.lat, wp.lng], {
      icon: L.divIcon({
        html: markerHtml,
        className: 'custom-div-icon',
        iconSize: wp.type === 'photo' ? [36, 36] : [20, 20],
        iconAnchor: wp.type === 'photo' ? [18, 18] : [10, 10]
      })
    }).addTo(map);

    marker._waypoint = wp;
    photoMarkers.push(marker);
  });

  // Create current position marker
  currentMarker = L.marker([processedCoordinates[0].lat, processedCoordinates[0].lng], {
    icon: L.divIcon({
      html: '<div class="pulse-marker"></div>',
      className: 'custom-div-icon',
      iconSize: [20, 20],
      iconAnchor: [10, 10]
    })
  }).addTo(map);

  // Fit bounds
  map.fitBounds(routePolyline.getBounds(), { padding: [50, 50] });
}

// Calculate photo route stats
function calculatePhotoStats() {
  totalDistance = 0;

  for (let i = 1; i < processedCoordinates.length; i++) {
    totalDistance += calculateDistance(
      processedCoordinates[i - 1].lat,
      processedCoordinates[i - 1].lng,
      processedCoordinates[i].lat,
      processedCoordinates[i].lng
    );
  }

  const distanceText = (totalDistance / 1000).toFixed(2) + ' km';
  document.getElementById('distance').textContent = distanceText;
  document.getElementById('points').textContent = photoAnimationData.totalLocations + ' locations';

  const mobileDistanceEl = document.getElementById('mobileDistance');
  if (mobileDistanceEl) mobileDistanceEl.textContent = distanceText;
}

// Show photo popup at location
function showPhotoPopup(waypoint, markerPosition) {
  if (!waypoint || !waypoint.photos || waypoint.photos.length === 0) return;

  const container = document.getElementById('photoPopupContainer');
  const popup = document.getElementById('photoPopup');
  const imagesDiv = document.getElementById('photoPopupImages');
  const locationDiv = document.getElementById('photoPopupLocation');

  // Build images HTML
  const photoCount = waypoint.photos.length;
  let sizeClass = '';
  if (photoCount === 1) sizeClass = 'single';
  else if (photoCount === 2) sizeClass = 'double';

  imagesDiv.className = 'photo-popup-images ' + sizeClass;
  imagesDiv.innerHTML = waypoint.photos.slice(0, 6).map(p =>
    `<img src="${p.dataUrl}" alt="${p.name}">`
  ).join('');

  // Location text
  locationDiv.textContent = `Location ${waypoint.index} - ${photoCount} photo${photoCount > 1 ? 's' : ''}`;

  // Position popup above marker
  const mapContainer = document.getElementById('map');
  const mapRect = mapContainer.getBoundingClientRect();

  // Get marker screen position
  const point = map.latLngToContainerPoint([waypoint.lat, waypoint.lng]);

  container.style.left = (mapRect.left + point.x) + 'px';
  container.style.top = (mapRect.top + point.y - 20) + 'px';
  container.style.transform = 'translate(-50%, -100%)';

  // Show with animation
  popup.classList.remove('hiding');
  container.classList.remove('is-hidden');
  photoPopupVisible = true;

  // Highlight marker
  photoMarkers.forEach(m => {
    if (m._waypoint === waypoint) {
      const el = m.getElement();
      if (el) {
        const markerEl = el.querySelector('.photo-location-marker');
        if (markerEl) markerEl.classList.add('active');
      }
    }
  });
}

// Hide photo popup
function hidePhotoPopup() {
  if (!photoPopupVisible) return;

  const container = document.getElementById('photoPopupContainer');
  const popup = document.getElementById('photoPopup');

  popup.classList.add('hiding');

  setTimeout(() => {
    container.classList.add('is-hidden');
    popup.classList.remove('hiding');
  }, 300);

  photoPopupVisible = false;

  // Remove highlight from markers
  photoMarkers.forEach(m => {
    const el = m.getElement();
    if (el) {
      const markerEl = el.querySelector('.photo-location-marker');
      if (markerEl) markerEl.classList.remove('active');
    }
  });
}

// Override startAnimation for photo mode
const originalStartAnimation = startAnimation;
startAnimation = function() {
  if (currentMode === 'photo' && photoAnimationData) {
    startPhotoAnimation();
  } else {
    originalStartAnimation();
  }
};

// Photo animation loop
function startPhotoAnimation() {
  isPlaying = true;
  document.getElementById('playIcon').innerHTML = `
    <svg class="play-icon-svg" viewBox="0 0 24 24">
      <rect x="6" y="4" width="4" height="16"/>
      <rect x="14" y="4" width="4" height="16"/>
    </svg>
  `;
  document.getElementById('playText').textContent = 'Pause';

  const pointsPerFrame = Math.max(1, Math.floor(animationSpeed / 50));
  const frameInterval = Math.max(10, Math.floor(500 / animationSpeed));

  let pauseUntil = 0;
  let lastWaypointIndex = -1;

  animationInterval = setInterval(() => {
    const now = Date.now();

    // Handle pause for photo display
    if (pauseUntil > now) {
      return;
    }

    if (animationIndex < processedCoordinates.length) {
      // Build animated trail
      const displayPath = processedCoordinates.slice(0, animationIndex + 1).map(p => [p.lat, p.lng]);
      animatedPolyline.setLatLngs(displayPath);

      // Update marker position
      const currentPoint = processedCoordinates[animationIndex];
      currentMarker.setLatLng([currentPoint.lat, currentPoint.lng]);

      // Check for waypoint
      if (currentPoint.waypoint && currentPoint.waypoint.type === 'photo') {
        const wpIdx = photoAnimationData.waypoints.indexOf(currentPoint.waypoint);

        if (wpIdx !== lastWaypointIndex) {
          lastWaypointIndex = wpIdx;

          // Show popup and pause
          showPhotoPopup(currentPoint.waypoint);
          pauseUntil = now + 2000; // Pause for 2 seconds

          // Pan to location
          map.panTo([currentPoint.lat, currentPoint.lng]);

          return;
        }
      } else {
        hidePhotoPopup();
      }

      // Update progress
      const progress = Math.round((animationIndex / (processedCoordinates.length - 1)) * 100);
      document.getElementById('progress').textContent = progress + '%';

      const mobileProgressEl = document.getElementById('mobileProgress');
      if (mobileProgressEl) mobileProgressEl.textContent = progress + '%';

      // Follow mode
      if (followMode && animationIndex % 10 === 0) {
        map.panTo([currentPoint.lat, currentPoint.lng]);
      }

      animationIndex = Math.min(animationIndex + pointsPerFrame, processedCoordinates.length);

      // Check completion
      if (animationIndex >= processedCoordinates.length) {
        hidePhotoPopup();
        document.getElementById('progress').textContent = '100%';
        pauseAnimation();
        animationIndex = processedCoordinates.length;
      }
    }
  }, frameInterval);
}

// Photo animation video export
async function exportPhotoAnimation() {
  if (!photoAnimationData) {
    throw new Error('No photo animation data');
  }

  // Use similar export logic as GPX but with photo popups
  await exportAnimation();
}

// Initialize photo mode event listeners
function initPhotoModeListeners() {
  // Mode tabs
  document.querySelectorAll('.mode-tab').forEach(tab => {
    tab.addEventListener('click', () => switchMode(tab.dataset.mode));
  });

  // Photo file upload
  const photoInput = document.getElementById('photoFiles');
  if (photoInput) {
    photoInput.addEventListener('change', handlePhotoUpload);
  }

  // Setup panel close
  const closeSetup = document.getElementById('closePhotoSetup');
  if (closeSetup) {
    closeSetup.addEventListener('click', () => {
      document.getElementById('photoSetupPanel').classList.add('is-hidden');
    });
  }

  // Custom location checkboxes
  const useStart = document.getElementById('useStartLocation');
  if (useStart) {
    useStart.addEventListener('change', (e) => {
      const pickBtn = document.getElementById('pickStartBtn');
      const preview = document.getElementById('startLocationPreview');

      if (e.target.checked) {
        pickBtn.classList.remove('is-hidden');
      } else {
        pickBtn.classList.add('is-hidden');
        preview.classList.add('is-hidden');
        customStartLocation = null;
        updateCustomLocationMarkers();
      }
    });
  }

  const useEnd = document.getElementById('useEndLocation');
  if (useEnd) {
    useEnd.addEventListener('change', (e) => {
      const pickBtn = document.getElementById('pickEndBtn');
      const preview = document.getElementById('endLocationPreview');

      if (e.target.checked) {
        pickBtn.classList.remove('is-hidden');
      } else {
        pickBtn.classList.add('is-hidden');
        preview.classList.add('is-hidden');
        customEndLocation = null;
        updateCustomLocationMarkers();
      }
    });
  }

  // Pick location buttons
  const pickStart = document.getElementById('pickStartBtn');
  if (pickStart) {
    pickStart.addEventListener('click', () => startLocationPicking('start'));
  }

  const pickEnd = document.getElementById('pickEndBtn');
  if (pickEnd) {
    pickEnd.addEventListener('click', () => startLocationPicking('end'));
  }

  // Cancel location picking
  const cancelPick = document.getElementById('cancelLocationPick');
  if (cancelPick) {
    cancelPick.addEventListener('click', cancelLocationPicking);
  }

  // Map click for location picking
  map.on('click', handleMapClickForLocation);

  // Generate animation button
  const generateBtn = document.getElementById('generatePhotoAnimation');
  if (generateBtn) {
    generateBtn.addEventListener('click', generatePhotoAnimation);
  }
}

// Add init call to DOMContentLoaded
const originalDOMContentLoaded = document.addEventListener;
document.addEventListener('DOMContentLoaded', function() {
  // Wait for map to be initialized, then init photo mode
  setTimeout(initPhotoModeListeners, 100);
});
