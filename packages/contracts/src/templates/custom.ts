import type { DecisionTemplate } from './types';

export const CUSTOM_V1: DecisionTemplate = {
  id: 'custom-v1',
  version: '1.0.0',
  category: 'CUSTOM',
  title: 'Custom decision',
  description:
    'Compare any alternatives on criteria you define. You choose the criteria and how much each matters.',
  defaultOptions: [],
  factors: [],
  variables: [],
  rules: [],
  modelBindings: [{ modelId: 'weighted-scoring', modelVersion: '1' }],
  guidance: [
    'Define at least two options and the criteria that matter to you.',
    'Weights are optional. Scores are only weighted if you choose weights, and every score and weight stays visible.',
  ],
};
