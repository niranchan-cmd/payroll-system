const express = require('express');
const router = express.Router();
const { getInviteByToken, submitOnboarding } = require('../controllers/onboarding.controller');
const { validate, onboardingValidators } = require('../middlewares/validation.middleware');

// Public self-onboarding endpoints (token-authenticated)
router.get('/:token', getInviteByToken);
router.post('/:token', validate(onboardingValidators.submitOnboarding), submitOnboarding);

module.exports = router;
