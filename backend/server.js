const express = require('express');
const cors = require('cors');
const { db } = require('./db');
const simulationRoutes = require('./routes/simulation');
const commercialRoutes = require('./routes/commercial');
const assuranceRoutes = require('./routes/assurance');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => {
  try {
    const result = db.prepare('SELECT 1 AS ok').get();

    res.json({
      status: 'ok',
      database: result.ok === 1 ? 'connected' : 'error',
      application: 'Autonomous Supermarket'
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Database health check failed'
    });
  }
});

app.use('/api', simulationRoutes);
app.use('/api', commercialRoutes);
app.use('/api', assuranceRoutes);

app.use((error, req, res, next) => {
  console.error('Unhandled API error:', error);

  res.status(500).json({
    error: 'Internal server error'
  });
});

app.listen(PORT, () => {
  console.log(`Autonomous Supermarket API running at http://localhost:${PORT}`);
});
