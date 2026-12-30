const mongoose = require('mongoose');

const eventLogSchema = new mongoose.Schema(
  {
    vmId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VM',
      required: true,
      index: true,
    },
    vmName: {
      type: String,
      required: true,
      trim: true,
    },
    tenantId: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['CREATE', 'START', 'STOP', 'TERMINATE', 'MIGRATE', 'REJECT'],
      required: true,
      index: true,
    },
    fromHostId: {
      type: String,
      default: null,
    },
    toHostId: {
      type: String,
      default: null,
    },
    vcpu: {
      type: Number,
      required: true,
    },
    ramGb: {
      type: Number,
      required: true,
    },
    osImage: {
      type: String,
      default: null,
    },
    placementPolicy: {
      type: String,
      default: null,
    },
    performedBy: {
      type: String,
      default: 'system',
    },
    details: {
      type: String,
      default: '',
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { timestamps: true }
);

eventLogSchema.index({ tenantId: 1, timestamp: 1 });
eventLogSchema.index({ vmId: 1, timestamp: 1 });

module.exports = mongoose.model('EventLog', eventLogSchema);
