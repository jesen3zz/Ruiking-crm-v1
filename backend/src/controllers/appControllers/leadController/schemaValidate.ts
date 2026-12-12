const Joi = require('joi');

const schema = Joi.object({
  client: Joi.alternatives().try(Joi.string(), Joi.object()).allow('', null),
  firstName: Joi.string().required(),
  lastName: Joi.string().allow('').default(''),
  email: Joi.string().allow('', null),
  phone: Joi.string().allow('', null),
  company: Joi.string().allow('', null),
  jobTitle: Joi.string().allow('', null),
  address: Joi.string().allow('', null),
  country: Joi.string().allow('', null),
  status: Joi.string().valid('new', 'reached', 'interested', 'not interested'),
  notes: Joi.string().allow('', null),
  source: Joi.string().allow('', null),
  assigned: Joi.alternatives().try(Joi.string(), Joi.object()).allow('', null),
  enabled: Joi.boolean(),
});

module.exports = schema;

export {};
