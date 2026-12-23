const mongoose = require('mongoose');

let pending;

async function connectDB() {
  if (mongoose.connection.readyState === 1) return;
  if (!pending) {
    pending = mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 8000,
    }).finally(() => {
      pending = undefined;
    });
  }
  await pending;
}

module.exports = connectDB;
