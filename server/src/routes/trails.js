import { Router } from 'express';
import mongoose from 'mongoose';
import Trail from '../models/Trail.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { computeStats, sanitizePoints } from '../utils/geo.js';

const router = Router();
router.use(requireAuth);

const LIST_FIELDS = '-points';
const isId = (id) => mongoose.isValidObjectId(id);

// GET /api/trails — completed trails, newest first (without the heavy points array)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
    const before = req.query.before ? new Date(req.query.before) : null;
    const filter = { user: req.userId };
    if (before && !Number.isNaN(before.getTime())) filter.startedAt = { $lt: before };

    const trails = await Trail.find(filter).select(LIST_FIELDS).sort({ startedAt: -1 }).limit(limit);
    res.json({ trails });
  })
);

// GET /api/trails/:id — full trail including every coordinate
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Trail not found' });
    const trail = await Trail.findOne({ _id: req.params.id, user: req.userId });
    if (!trail) return res.status(404).json({ message: 'Trail not found' });
    res.json({ trail });
  })
);

// POST /api/trails — save a finished trail (idempotent on clientId)
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { clientId, name, startedAt, endedAt } = req.body || {};
    if (!clientId || typeof clientId !== 'string' || clientId.length > 64) {
      return res.status(400).json({ message: 'clientId is required' });
    }

    const existing = await Trail.findOne({ user: req.userId, clientId }).select(LIST_FIELDS);
    if (existing) return res.status(200).json({ trail: existing, duplicate: true });

    const points = sanitizePoints(req.body.points);
    if (!points) return res.status(400).json({ message: 'A trail needs at least 2 valid points' });

    const start = new Date(startedAt || points[0].t);
    const end = new Date(endedAt || points[points.length - 1].t);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
      return res.status(400).json({ message: 'Invalid start or end time' });
    }

    const stats = computeStats(points);
    try {
      const trail = await Trail.create({
        user: req.userId,
        clientId,
        name: String(name || '').trim().slice(0, 120) || 'Untitled trail',
        startedAt: start,
        endedAt: end,
        duration: Math.round((end - start) / 1000),
        ...stats,
        points,
      });
      const json = trail.toJSON();
      delete json.points;
      res.status(201).json({ trail: json });
    } catch (err) {
      // Two uploads racing with the same clientId
      if (err.code === 11000) {
        const dup = await Trail.findOne({ user: req.userId, clientId }).select(LIST_FIELDS);
        return res.status(200).json({ trail: dup, duplicate: true });
      }
      throw err;
    }
  })
);

// PATCH /api/trails/:id — rename
router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Trail not found' });
    const name = String(req.body?.name || '').trim().slice(0, 120);
    if (!name) return res.status(400).json({ message: 'Name cannot be empty' });

    const trail = await Trail.findOneAndUpdate(
      { _id: req.params.id, user: req.userId },
      { $set: { name } },
      { new: true, projection: LIST_FIELDS }
    );
    if (!trail) return res.status(404).json({ message: 'Trail not found' });
    res.json({ trail });
  })
);

// DELETE /api/trails/:id
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Trail not found' });
    const result = await Trail.deleteOne({ _id: req.params.id, user: req.userId });
    if (!result.deletedCount) return res.status(404).json({ message: 'Trail not found' });
    res.status(204).end();
  })
);

export default router;
