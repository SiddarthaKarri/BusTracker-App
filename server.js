const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

mongoose.connect("mongodb://localhost:27017/bus-tracking", {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
.then(() => console.log("✅ MongoDB connected"))
.catch(err => console.log("❌ MongoDB connection error:", err));

const LocationSchema = new mongoose.Schema({
  busNumber: String,
  vehicleNumber: String,
  latitude: Number,
  longitude: Number,
  timestamp: { type: Date, default: Date.now },
});

const Location = mongoose.model("Location", LocationSchema);

app.post("/api/location", async (req, res) => {
  try {
    const { busNumber, vehicleNumber, latitude, longitude } = req.body;
    if (!latitude || !longitude) {
      return res.status(400).json({ success: false, message: "Missing coordinates" });
    }

    // Save location
    const data = new Location({ busNumber, vehicleNumber, latitude, longitude });
    await data.save();

    // Get last synced timestamp for this bus
    const lastLocation = await Location.findOne({ busNumber, vehicleNumber })
      .sort({ timestamp: -1 })
      .limit(1);

    res.json({
      success: true,
      lastSynced: lastLocation ? lastLocation.timestamp : new Date(),
    });
  } catch (err) {
    console.error("Error saving location:", err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

app.listen(5000, () => console.log("✅ Server running on port 5000"));
