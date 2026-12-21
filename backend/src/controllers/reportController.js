const reportService = require('../services/reportService');

/**
 * GET /api/reports/daily?date=YYYY-MM-DD
 * Returns daily glucose summary and individual readings for the authenticated user.
 */
const getDailyReport = async (req, res, next) => {
  try {
    // Always use verified JWT user ID, never query/body user_id
    const userId = req.user.id;
    const { date } = req.query;

    const report = await reportService.getDailyReport(userId, date);

    return res.status(200).json({
      success: true,
      data: report,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/reports/month-to-date?date=YYYY-MM-DD
 * Returns month-to-date glucose summary from day 1 of that month through date.
 */
const getMonthToDateReport = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { date } = req.query;

    const report = await reportService.getMonthToDateReport(userId, date);

    return res.status(200).json({
      success: true,
      data: report,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/reports/previous-month
 * Optional ?date=YYYY-MM-DD reference date (defaults to today).
 * Returns summary for the complete previous calendar month.
 */
const getPreviousMonthReport = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const referenceDate = req.query.date;

    const report = await reportService.getPreviousMonthReport(userId, referenceDate);

    return res.status(200).json({
      success: true,
      data: report,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getDailyReport,
  getMonthToDateReport,
  getPreviousMonthReport,
};
