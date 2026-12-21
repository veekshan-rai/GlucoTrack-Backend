const readingService = require('../services/readingService');

/**
 * POST /api/readings
 * Creates a new blood glucose reading for the authenticated user.
 */
const createReading = async (req, res, next) => {
  try {
    // Always get user ID from verified JWT (req.user.id), never from req.body
    const userId = req.user.id;
    const { reading_date, time_slot, glucose_value } = req.body;

    const reading = await readingService.createReading(userId, {
      reading_date,
      time_slot,
      glucose_value,
    });

    return res.status(201).json({
      success: true,
      message: 'Reading added successfully.',
      data: { reading },
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    return next(error);
  }
};

/**
 * GET /api/readings
 * Returns all readings belonging to the authenticated user.
 */
const getAllReadings = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const readings = await readingService.getAllReadings(userId);

    return res.status(200).json({
      success: true,
      count: readings.length,
      data: { readings },
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    return next(error);
  }
};

/**
 * GET /api/readings/:id
 * Returns a single reading belonging to the authenticated user.
 */
const getReadingById = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const readingId = Number(req.params.id);
    const reading = await readingService.getReadingById(userId, readingId);

    return res.status(200).json({
      success: true,
      data: { reading },
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    return next(error);
  }
};

/**
 * PUT /api/readings/:id
 * Updates an existing reading belonging to the authenticated user.
 */
const updateReading = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const readingId = Number(req.params.id);
    const { reading_date, time_slot, glucose_value } = req.body;

    const reading = await readingService.updateReading(userId, readingId, {
      reading_date,
      time_slot,
      glucose_value,
    });

    return res.status(200).json({
      success: true,
      message: 'Reading updated successfully.',
      data: { reading },
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    return next(error);
  }
};

/**
 * DELETE /api/readings/:id
 * Deletes a reading belonging to the authenticated user.
 */
const deleteReading = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const readingId = Number(req.params.id);
    await readingService.deleteReading(userId, readingId);

    return res.status(200).json({
      success: true,
      message: 'Reading deleted successfully.',
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    return next(error);
  }
};

module.exports = {
  createReading,
  getAllReadings,
  getReadingById,
  updateReading,
  deleteReading,
};
