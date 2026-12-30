const mongoose = require('mongoose');

const vmSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
    },
    tenantId: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    hostId: {
      type: String,
      required: true,
      index: true,
    },
    vcpu: {
      type: Number,
      required: true,
      min: 1,
    },
    ramGb: {
      type: Number,
      required: true,
      min: 1,
    },
    osImage: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['Running', 'Stopped', 'Terminated'],
      default: 'Running',
      index: true,
    },
    placementPolicyUsed: {
      type: String,
      enum: ['Best-Fit', 'First-Fit'],
      default: 'Best-Fit',
    },
    createdBy: {
      type: String,
      trim: true,
      lowercase: true,
    },
    lastStartedAt: {
      type: Date,
      default: Date.now,
    },
    lastStoppedAt: {
      type: Date,
      default: null,
    },
    terminatedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

vmSchema.index({ tenantId: 1, status: 1 });
vmSchema.index({ hostId: 1, status: 1 });

module.exports = mongoose.model('VM', vmSchema);
