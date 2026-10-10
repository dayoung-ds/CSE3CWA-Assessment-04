const express = require('express');
const cors = require('cors');
const { db } = require('./db');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => {
  const databaseCheck = db.prepare('SELECT 1 AS result').get();

  res.json({
    status: 'ok',
    application: 'Autonomous Supermarket',
    database: databaseCheck.result === 1 ? 'connected' : 'error'
  });
});

app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});
