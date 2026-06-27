const express = require('express');
const http = require('http');
const path = require('path');
const dotenv = require('dotenv');
const cors = require('cors');
const { Server } = require('socket.io');
const connectDB = require('./config/db');
const { errorHandler } = require('./middleware/errorMiddleware');
const { createSecurityLayer } = require('./securityLayer');

// Load environment variables
dotenv.config();

// Connect to Database
connectDB();

const app = express();
if (process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PUBLIC_DOMAIN || process.env.TRUST_PROXY) {
    app.set('trust proxy', 1);
}
const server = http.createServer(app);
const securityLayer = createSecurityLayer(server);

// Initialize Socket.IO for chat functionality
const io = new Server(server, {
    cors: {
        origin: (origin, cb) => {
            if (!origin || process.env.NODE_ENV !== 'production') {
                cb(null, true);
            } else {
                const allowed = (process.env.CORS_ORIGINS || 'http://localhost:5173')
                    .split(',').map(o => o.trim()).filter(Boolean);
                if (allowed.includes(origin)) {
                    cb(null, true);
                } else {
                    cb(new Error(`CORS blocked: ${origin}`));
                }
            }
        },
        methods: ['GET', 'POST'],
        credentials: true
    }
});

app.set('io', io);

// Inject io into req for downstream usage
app.use((req, res, next) => {
    req.io = io;
    next();
});

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Security Operations Center and request security layer
app.use('/soc', express.static(securityLayer.publicDir, { index: 'index.html', extensions: ['html'] }));
securityLayer.HONEYPOT_ROUTES.forEach(route => app.all(route, securityLayer.honeypot));
app.use(securityLayer.waf);
app.use('/api', securityLayer.router);
app.use('/api/security', securityLayer.router);
app.use(securityLayer.sessionTracker);

// Routes
app.use('/api', require('./routes/appRoutes'));
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/doctors', require('./routes/doctorRoutes'));
app.use('/api/appointments', require('./routes/appointmentRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/medical-records', require('./routes/medicalRecordRoutes'));

// Root route
app.get('/', (req, res) => {
    res.send('Tabibi API is running...');
});

// Error Handling Middleware
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
