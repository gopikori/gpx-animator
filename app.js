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
});
