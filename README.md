# 🗺️ GPX Route Animator

<p align="center">
  <img src="docs/images/street-map.png" alt="GPX Route Animator Interface" width="800">
</p>

<p align="center">
  <a href="https://gpx-animator.onrender.com">
    <img src="https://img.shields.io/badge/Live-Demo-green?style=for-the-badge" alt="Live Demo">
  </a>
  <img src="https://img.shields.io/badge/License-MIT-blue?style=for-the-badge" alt="License">
  <img src="https://img.shields.io/badge/Platform-Web-orange?style=for-the-badge" alt="Platform">
</p>

## ✨ Overview

GPX Route Animator is a web-based application that brings your GPS tracks to life through smooth animations. Upload any GPX file and watch your routes animate on interactive maps with multiple viewing styles. Perfect for visualizing hiking trails, bike rides, road trips, or any GPS-tracked journey.

## 🎯 Features

- **📁 Easy GPX Upload** - Drag and drop or select GPX files to instantly load your routes
- **🎬 Smooth Animation** - Watch your route come to life with customizable playback speed
- **🗺️ Multiple Map Styles** - Switch between Street, Satellite, Topographic, and Cycling maps
- **📱 Mobile Responsive** - Fully optimized for desktop, tablet, and mobile devices
- **🎥 Video Export** - Export your animated routes as video files (WebM/MP4)
- **⚡ Real-time Controls** - Play, pause, reset, and adjust speed on the fly
- **📊 Route Statistics** - View distance, duration, elevation, and progress information
- **🔒 Privacy-First** - All processing happens in your browser, no data uploaded to servers

## 🖼️ Screenshots

### Map Styles
<table>
  <tr>
    <td width="50%">
      <img src="docs/images/street-map.png" alt="Street Map View">
      <p align="center"><b>🗺️ Street Map</b><br>Clean and detailed street view</p>
    </td>
    <td width="50%">
      <img src="docs/images/satellite.png" alt="Satellite View">
      <p align="center"><b>🛰️ Satellite</b><br>Real-world aerial imagery</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/images/topographic.png" alt="Topographic View">
      <p align="center"><b>⛰️ Topographic</b><br>Terrain and elevation details</p>
    </td>
    <td width="50%">
      <img src="docs/images/cycling-map.png" alt="Cycling Map View">
      <p align="center"><b>🚴 Cycling Map</b><br>Optimized for bike routes</p>
    </td>
  </tr>
</table>

### 📱 Mobile Responsive Design
<p align="center">
  <img src="docs/images/mobile-view.png" alt="Mobile View" width="300">
  <br>
  <em>Fully responsive interface optimized for mobile devices</em>
</p>

## 🎥 Video Export Demo

<p align="center">
  <a href="https://github.com/gopikori/gpx-animator/raw/main/docs/images/animation.webm">
    <img src="docs/images/street-map.png" alt="Click to view video export sample" width="600">
  </a>
  <br>
  <em>📹 Click the image above to download and view a sample exported animation (3.3 MB WebM)</em>
</p>

The video export feature allows you to:
- Export in landscape (1280×720) or portrait (720×1280) orientation
- Choose any map style as the background
- Generate 30-second animations at 30 FPS
- Save as WebM or MP4 format (depending on browser support)

## 🚀 Quick Start

### Use the Live Version

Visit [https://gpx-animator.onrender.com](https://gpx-animator.onrender.com) to use the app immediately - no installation required!

### Run Locally

1. Clone the repository:
```bash
git clone https://github.com/gopikori/gpx-animator.git
cd gpx-animator
```

2. Install dependencies:
```bash
npm install
```

3. Start the server:
```bash
npm start
```

4. Open your browser and navigate to:
```
http://localhost:10000
```

## 💻 Usage Guide

### Loading GPX Files
1. Click the "📁 Choose GPX File" button
2. Select a GPX file from your computer
3. The route will automatically load and display

### Animation Controls
- **Play/Pause**: Start or pause the route animation
- **Reset**: Return to the beginning of the route
- **Follow**: Camera follows the GPS point during animation
- **Speed Slider**: Adjust animation speed from 1x to 1000x

### Animation Modes
- **Smooth Mode** (Default): Intelligently clusters GPS points to remove drift and create fluid animation
- **Realistic Mode**: Shows exact GPS data including pauses and time spent at locations

### Exporting Videos
1. Click "Export Video" button
2. Select orientation (landscape/portrait) and map style
3. Click "Start Export" and wait for processing
4. Download the generated video file

## 🛠️ Technical Stack

- **Frontend**: Vanilla JavaScript, HTML5, CSS3
- **Mapping**: Leaflet.js 1.9.4
- **Map Tiles**:
  - OpenStreetMap (Street View)
  - ArcGIS/ESRI (Satellite Imagery)
  - USGS (Topographic Maps)
  - CyclOSM (Cycling Maps)
- **Video Export**: MediaRecorder API
- **Server**: Express.js (for deployment)
- **Deployment**: Render / GitHub Pages / Any static host

## 📋 Browser Compatibility

| Browser | Animation | Video Export |
|---------|-----------|--------------|
| Chrome/Edge 90+ | ✅ Full Support | ✅ WebM/MP4 |
| Firefox 88+ | ✅ Full Support | ✅ WebM |
| Safari 14.1+ | ✅ Full Support | ⚠️ Limited |
| iOS Safari 14.3+ | ✅ Full Support | ⚠️ Manual Save |
| Android Chrome | ✅ Full Support | ✅ WebM |

## 🔒 Privacy & Security

- **No Data Upload**: All GPX processing happens entirely in your browser
- **No Tracking**: No analytics, cookies, or user tracking
- **No Backend Processing**: No server-side data storage
- **Secure**: Strong Content Security Policy (CSP) implemented
- **Open Source**: Full code transparency

## 🚀 Deployment

### Deploy to Render (Recommended)

1. Fork this repository
2. Create account on [Render](https://render.com)
3. New > Web Service > Connect your GitHub repo
4. Settings:
   - Build Command: `npm install`
   - Start Command: `npm start`
5. Deploy!

### Deploy to GitHub Pages

1. Fork this repository
2. Go to Settings → Pages
3. Select "Deploy from a branch" > main > / (root)
4. Your app will be available at: `https://[username].github.io/gpx-animator/`

### Deploy to Netlify

Simply drag and drop the project folder to [Netlify Drop](https://app.netlify.com/drop)

### Deploy to Vercel

```bash
npm i -g vercel
vercel
```

## 📁 Project Structure

```
gpx-animator/
├── index.html          # Main HTML file
├── app.js             # Application JavaScript
├── app.css            # Styles
├── server.js          # Express server for deployment
├── package.json       # Node dependencies
├── sample.gpx         # Default sample GPX file
├── docs/
│   └── images/        # Screenshots and demo media
│       ├── street-map.png
│       ├── satellite.png
│       ├── topographic.png
│       ├── cycling-map.png
│       ├── mobile-view.png
│       └── animation.webm
└── README.md          # This file
```

## ⚙️ Technical Details

### GPX Processing
- **Smart Clustering**: Groups GPS points within dynamic radius to handle GPS drift
- **Catmull-Rom Spline Interpolation**: Creates smooth curves between points
- **Dynamic Speed Calculation**: Automatically adjusts for ~30 second playback
- **Elevation Support**: Displays elevation data when available in GPX

### Performance Optimizations
- Efficient route clustering reduces points from thousands to hundreds
- Canvas-based video rendering for smooth export
- Optimized tile loading with CORS support
- Memory-efficient processing for large GPX files

## 🎨 Customization

### Changing Default Animation Duration

Modify the target duration in `app.js`:
```javascript
const targetDuration = 30; // Change to desired seconds
```

### Adding Custom Map Layers

Add new tile providers in the `tileLayers` object:
```javascript
customLayer: L.tileLayer('https://your-tile-server/{z}/{x}/{y}.png', {
    attribution: 'Your Attribution',
    maxZoom: 19
})
```

## 🐛 Troubleshooting

### GPX File Not Loading
- Ensure the GPX file is valid XML format
- Check browser console for errors (F12)
- Verify file size is reasonable (< 50MB recommended)

### Video Export Issues
- Ensure browser supports MediaRecorder API
- Check console for CORS errors
- Try using Chrome/Firefox for best compatibility

### Map Not Displaying
- Check internet connection (requires tile server access)
- Try refreshing the page
- Clear browser cache

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📄 License

This project is open source and available under the MIT License.

## 🙏 Acknowledgments

- [Leaflet.js](https://leafletjs.com/) for the amazing mapping library
- [OpenStreetMap](https://www.openstreetmap.org/) contributors for map data
- [ArcGIS](https://www.arcgis.com/) for satellite imagery
- [USGS](https://www.usgs.gov/) for topographic maps
- [CyclOSM](https://www.cyclosm.org/) for cycling-focused maps

## 📧 Contact

- **Repository**: [https://github.com/gopikori/gpx-animator](https://github.com/gopikori/gpx-animator)
- **Live Demo**: [https://gpx-animator.onrender.com](https://gpx-animator.onrender.com)

---

<p align="center">
  Made with ❤️ for the GPS tracking community
</p>