module.exports = class ReportRateLimitError extends Error {
  constructor(seconds) {
    super('Too many reports. Please try again next minute.');
    this.name = 'ReportRateLimitError';
    this.retryAfterSeconds = seconds;
  }
};
