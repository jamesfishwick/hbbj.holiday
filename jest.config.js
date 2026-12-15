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
    // The pure scoring and readiness modules only. Collecting the CLI
    // entrypoints beside them reported 0% and took the global figure to 31%,
    // because they do their work at import time. Only create-playlists.mjs has
    // a substitute: the subprocess suite in createPlaylistsCli.test.js, which
    // istanbul cannot instrument. match-tracks.mjs and rescore-sidecars.mjs are
    // uncollected AND untested, which is how a scoring defect shipped in the
    // rescore, so they want their own tests rather than a wider glob.
    'scripts/spotify/lib/**/*.mjs',
    'scripts/genres/lib/**/*.mjs',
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
