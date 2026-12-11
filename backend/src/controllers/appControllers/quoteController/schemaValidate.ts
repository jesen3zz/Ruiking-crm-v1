const Joi = require('joi');

const schema = Joi.object({
  client: Joi.alternatives().try(Joi.string(), Joi.object()).required(),
  lead: Joi.alternatives().try(Joi.string(), Joi.object()).allow('', null).optional(),
  number: Joi.number().required(),
  year: Joi.number().required(),
  status: Joi.string().required(),
  notes: Joi.string().allow('', null),
  expiredDate: Joi.date().required(),
  date: Joi.date().required(),
  items: Joi.array()
    .items(
      Joi.object({
        _id: Joi.string().allow('').optional(),
        product: Joi.alternatives().try(Joi.string(), Joi.object()).allow(null, ''),
        itemName: Joi.string().required(),
        description: Joi.string().allow('', null),
        quantity: Joi.number().required(),
        price: Joi.number().required(),
        total: Joi.number().optional(),
      }).required()
    )
    .required(),
  taxRate: Joi.alternatives().try(Joi.number(), Joi.string()).allow('', null).default(0),
});

module.exports = schema;

export {};
