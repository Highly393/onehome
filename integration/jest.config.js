// Runs against the local Supabase stack (`npx supabase start`). Not part of `npm test`.
module.exports = {
  rootDir: '..',
  testMatch: ['<rootDir>/integration/**/*.test.ts'],
  testEnvironment: 'node',
  transform: { '^.+\\.tsx?$': ['babel-jest', { presets: ['babel-preset-expo'] }] },
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  testTimeout: 30000,
};
