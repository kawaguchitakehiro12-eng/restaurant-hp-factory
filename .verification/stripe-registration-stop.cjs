'use strict';

// Registration-only branch. No build or environment-variable reads are performed.
console.error('VERIFY_STRIPE_SANDBOX_REGISTRATION_ONLY');
process.exitCode = 1;
