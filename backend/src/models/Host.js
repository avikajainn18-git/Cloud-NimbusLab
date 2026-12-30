const mongoose = require('mongoose');

const hostSchema = new mongoose.Schema(
  {
    hostId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    zone: {
      type: String,
      default: 'rack-a',
      trim: true,
    },
    physicalCores: {
      type: Number,
      required: true,
      min: 1,
    },
    vcpuCapacity: {
      type: Number,
      required: true,
      min: 1,
    },
    ramCapacityGb: {
      type: Number,
      required: true,
      min: 1,
    },
    status: {
      type: String,
      enum: ['Online', 'Offline'],
      default: 'Online',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Host', hostSchema);
