const express = require('express');
const { authLimiter } = require('../middleware/rate-limit');
const authController = require('../controllers/auth.controller');

const router = express.Router();

router.get('/status', authController.getSessionStatus);
router.get('/google', authLimiter, authController.startGoogleAuth);
router.get('/google/callback', authLimiter, authController.handleGoogleCallback);
router.post('/logout', authController.logout);

module.exports = router;
