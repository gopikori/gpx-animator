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

// Elevation profile state
let elevationProfileCollapsed = false;
let elevationStats = { min: 0, max: 0, gain: 0, loss: 0 };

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

  // Calculate and display elevation profile
  calculateElevationStats();
  drawElevationProfile();
}

// Calculate elevation statistics
function calculateElevationStats() {
  if (routeCoordinates.length === 0) return;

  let minElev = Infinity;
  let maxElev = -Infinity;
  let totalGain = 0;
  let totalLoss = 0;
  let prevElev = null;

  for (const coord of routeCoordinates) {
    const elev = coord.elevation || 0;

    if (elev < minElev) minElev = elev;
    if (elev > maxElev) maxElev = elev;

    if (prevElev !== null) {
      const diff = elev - prevElev;
      if (diff > 0) {
        totalGain += diff;
      } else {
        totalLoss += Math.abs(diff);
      }
    }
    prevElev = elev;
  }

  // Handle edge case where all elevations are 0
  if (minElev === Infinity) minElev = 0;
  if (maxElev === -Infinity) maxElev = 0;

  elevationStats = {
    min: Math.round(minElev),
    max: Math.round(maxElev),
    gain: Math.round(totalGain),
    loss: Math.round(totalLoss)
  };

  // Update stats display
  const elevMinEl = document.getElementById('elevMin');
  const elevMaxEl = document.getElementById('elevMax');
  const elevGainEl = document.getElementById('elevGain');
  const elevLossEl = document.getElementById('elevLoss');

  if (elevMinEl) elevMinEl.textContent = elevationStats.min + ' m';
  if (elevMaxEl) elevMaxEl.textContent = elevationStats.max + ' m';
  if (elevGainEl) elevGainEl.textContent = '+' + elevationStats.gain + ' m';
  if (elevLossEl) elevLossEl.textContent = '-' + elevationStats.loss + ' m';
}

// Draw elevation profile on canvas
function drawElevationProfile(progressRatio = 0) {
  const canvas = document.getElementById('elevationCanvas');
  if (!canvas || routeCoordinates.length === 0) return;

  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;
  const padding = { top: 10, right: 10, bottom: 10, left: 10 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  // Clear canvas
  ctx.clearRect(0, 0, width, height);

  // Get elevation range with padding
  const minElev = elevationStats.min;
  const maxElev = elevationStats.max;
  const elevRange = maxElev - minElev || 1; // Avoid division by zero

  // Calculate points for the elevation curve
  const points = [];
  const step = Math.max(1, Math.floor(routeCoordinates.length / chartWidth));

  for (let i = 0; i < routeCoordinates.length; i += step) {
    const x = padding.left + (i / (routeCoordinates.length - 1)) * chartWidth;
    const elev = routeCoordinates[i].elevation || 0;
    const normalizedElev = (elev - minElev) / elevRange;
    const y = padding.top + chartHeight - (normalizedElev * chartHeight);
    points.push({ x, y, elev });
  }

  // Ensure last point is included
  if (points.length > 0) {
    const lastCoord = routeCoordinates[routeCoordinates.length - 1];
    const lastElev = lastCoord.elevation || 0;
    const lastY = padding.top + chartHeight - ((lastElev - minElev) / elevRange * chartHeight);
    points.push({ x: padding.left + chartWidth, y: lastY, elev: lastElev });
  }

  if (points.length < 2) return;

  // Draw gradient fill for completed portion
  const progressX = padding.left + progressRatio * chartWidth;

  // Create gradient for completed portion
  const gradientCompleted = ctx.createLinearGradient(0, padding.top, 0, height);
  gradientCompleted.addColorStop(0, 'rgba(102, 126, 234, 0.6)');
  gradientCompleted.addColorStop(1, 'rgba(102, 126, 234, 0.1)');

  // Create gradient for remaining portion
  const gradientRemaining = ctx.createLinearGradient(0, padding.top, 0, height);
  gradientRemaining.addColorStop(0, 'rgba(150, 150, 150, 0.3)');
  gradientRemaining.addColorStop(1, 'rgba(150, 150, 150, 0.05)');

  // Draw filled area for remaining (gray) portion
  ctx.beginPath();
  ctx.moveTo(progressX, height - padding.bottom);

  let startedRemaining = false;
  for (const pt of points) {
    if (pt.x >= progressX) {
      if (!startedRemaining) {
        // Find interpolated Y at progressX
        const interpY = getInterpolatedY(points, progressX);
        ctx.lineTo(progressX, interpY);
        startedRemaining = true;
      }
      ctx.lineTo(pt.x, pt.y);
    }
  }
  ctx.lineTo(padding.left + chartWidth, height - padding.bottom);
  ctx.closePath();
  ctx.fillStyle = gradientRemaining;
  ctx.fill();

  // Draw filled area for completed (colored) portion
  ctx.beginPath();
  ctx.moveTo(padding.left, height - padding.bottom);

  for (const pt of points) {
    if (pt.x <= progressX) {
      ctx.lineTo(pt.x, pt.y);
    }
  }

  // Add interpolated point at progress position
  const interpY = getInterpolatedY(points, progressX);
  ctx.lineTo(progressX, interpY);
  ctx.lineTo(progressX, height - padding.bottom);
  ctx.closePath();
  ctx.fillStyle = gradientCompleted;
  ctx.fill();

  // Draw the elevation line
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.strokeStyle = 'rgba(102, 126, 234, 0.8)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Draw progress indicator line
  if (progressRatio > 0 && progressRatio < 1) {
    ctx.beginPath();
    ctx.moveTo(progressX, padding.top);
    ctx.lineTo(progressX, height - padding.bottom);
    ctx.strokeStyle = 'rgba(102, 126, 234, 1)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Draw progress dot
    ctx.beginPath();
    ctx.arc(progressX, interpY, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#667eea';
    ctx.fill();
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

// Helper function to get interpolated Y value at a given X
function getInterpolatedY(points, targetX) {
  for (let i = 0; i < points.length - 1; i++) {
    if (points[i].x <= targetX && points[i + 1].x >= targetX) {
      const ratio = (targetX - points[i].x) / (points[i + 1].x - points[i].x);
      return points[i].y + ratio * (points[i + 1].y - points[i].y);
    }
  }
  return points[points.length - 1].y;
}

// Toggle elevation profile panel
function toggleElevationProfile() {
  elevationProfileCollapsed = !elevationProfileCollapsed;
  const panel = document.getElementById('elevationProfile');
  if (panel) {
    panel.classList.toggle('collapsed', elevationProfileCollapsed);
  }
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

      // Update elevation profile with current progress
      const progressRatio = animationIndex / (animationData.length - 1);
      drawElevationProfile(progressRatio);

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

        // Update elevation profile to show complete
        drawElevationProfile(1);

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

  // Reset elevation profile to show no progress
  drawElevationProfile(0);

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

  // Elevation profile toggle
  const elevationHeader = document.getElementById('elevationHeader');
  if (elevationHeader) elevationHeader.addEventListener('click', toggleElevationProfile);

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
