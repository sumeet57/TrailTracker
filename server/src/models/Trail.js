import mongoose from 'mongoose';

const pointSchema = new mongoose.Schema(
  {
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    alt: { type: Number, default: null }, // metres, if the device provides it
    acc: { type: Number, default: null }, // horizontal accuracy in metres
    t: { type: Number, required: true }, // epoch ms
  },
  { _id: false }
);

const trailSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // Generated on the device when the trail starts. Makes uploads idempotent,
    // so retrying an upload after a flaky connection never creates duplicates.
    clientId: { type: String, required: true, maxlength: 64 },
    name: { type: String, trim: true, maxlength: 120, default: 'Untitled trail' },
    startedAt: { type: Date, required: true },
    endedAt: { type: Date, required: true },

    // Derived stats (computed on the server)
    distance: { type: Number, default: 0 }, // metres
    duration: { type: Number, default: 0 }, // seconds
    movingTime: { type: Number, default: 0 }, // seconds spent moving
    elevationGain: { type: Number, default: null }, // metres
    pointCount: { type: Number, default: 0 },
    bbox: { type: [Number], default: undefined }, // [minLng, minLat, maxLng, maxLat]
    preview: { type: [[Number]], default: undefined }, // simplified [[lat, lng]] for list thumbnails

    points: { type: [pointSchema], default: [] },
  },
  { timestamps: true }
);

trailSchema.index({ user: 1, clientId: 1 }, { unique: true });
trailSchema.index({ user: 1, startedAt: -1 });

trailSchema.set('toJSON', {
  transform: (_doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export default mongoose.model('Trail', trailSchema);
