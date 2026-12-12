import { createDefaultPreset, JestConfigWithTsJest } from 'ts-jest';

const tsjPreset = createDefaultPreset();

const jestConfig: JestConfigWithTsJest = {
    preset: 'ts-jest',
    testEnvironment: 'node',
    verbose: true,
    roots: ['<rootDir>'],
    transform: {
        ...tsjPreset.transform,
    },
    testMatch: ['<rootDir>/tests/**/*.ts'],
    modulePaths: ['<rootDir>/src'],
    moduleNameMapper: {
        '^@/(.+)': '<rootDir>/src/$1',
        '^@test/(.+)': '<rootDir>/arc/tests/$1',
    },
};

export default jestConfig;
