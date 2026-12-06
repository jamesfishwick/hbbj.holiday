const nextJest = require('next/jest');

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files in your test environment
  dir: './',
});

// Add any custom config to be passed to Jest
const customJestConfig = {
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  testEnvironment: 'jest-environment-jsdom',
  moduleNameMapper: {
    '^@components/(.*)$': '<rootDir>/components/$1',
    '^@utils/(.*)$': '<rootDir>/utils/$1',
    '^@config/(.*)$': '<rootDir>/config/$1',
  },
  transformIgnorePatterns: ['/node_modules/', '^.+\\.module\\.(css|sass|scss)$'],
  moduleFileExtensions: ['js', 'mjs', 'jsx', 'json', 'node'],
  testMatch: [
    '<rootDir>/tests/**/*.test.js',
    '<rootDir>/tests/**/*.test.jsx',
    '<rootDir>/tests/**/*.test.ts',
    '<rootDir>/tests/**/*.test.tsx',
  ],
  collectCoverageFrom: [
    'utils/**/*.{js,mjs}',
    'components/**/Playlist.js',
    // The modules this branch adds. Leaving them out meant the diff's whole
    // reason for existing was uncollected, so adding a test for any of them
    // moved no number and the gate could not notice their absence.
    'components/common/MixPlayer/**/*.js',
    'components/common/SpotifyEmbed/**/*.js',
    // The pure scoring and readiness modules only. The CLI entrypoints beside
    // them do their work at import time and are exercised by the subprocess
    // suite in tests/utils/createPlaylistsCli.test.js, which istanbul cannot
    // see, so collecting them reports 0% for code that is in fact driven and
    // drags the global figure far enough to stop meaning anything.
    'scripts/spotify/lib/**/*.mjs',
    '!**/*.d.ts',
    '!**/node_modules/**',
    '!**/.next/**',
    '!**/coverage/**',
    '!**/tests/**',
    '!**/cache.js',
    '!**/patience.js',
    '!**/index.js',
  ],
  coverageThreshold: {
    global: {
      branches: 70,
      functions: 70,
      lines: 70,
      statements: 70,
    },
    './utils/**/*.js': {
      branches: 65,
      functions: 100,
      lines: 95,
      statements: 95,
    },
  },
};

// createJestConfig is exported this way to ensure that next/jest can load the Next.js config which is async
module.exports = createJestConfig(customJestConfig);
