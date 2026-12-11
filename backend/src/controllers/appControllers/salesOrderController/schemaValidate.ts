const Joi = require('joi');

const schema = Joi.object({
  client: Joi.alternatives().try(Joi.string(), Joi.object()).required(),
  number: Joi.number().optional(),
  year: Joi.number().optional(),
  date: Joi.date().optional(),
  expiredDate: Joi.date().optional(),
  status: Joi.string()
    .valid(
      'draft',
      'pending',
      'confirmed',
      'in_production',
      'ready_to_ship',
      'balance_paid',
      'invoiced',
      'shipped',
      'delivered',
      'cancelled'
    )
    .optional(),
  currency: Joi.string().allow('', null).default('USD'),
  taxRate: Joi.number().min(0).default(0),
  discount: Joi.number().min(0).default(0),
  depositPercent: Joi.number().min(0).max(100).default(30),
  notes: Joi.string().allow('', null),
  revisionNotes: Joi.string().allow('', null),
  sourceQuote: Joi.alternatives().try(Joi.string(), Joi.object()).allow('', null).optional(),
  items: Joi.array()
    .items(
      Joi.object({
        _id: Joi.string().allow('', null).optional(),
        lineId: Joi.string().allow('', null).optional(),
        product: Joi.alternatives().try(Joi.string(), Joi.object()).allow(null, ''),
        itemName: Joi.string().required(),
        description: Joi.string().allow('', null),
        supplyType: Joi.string().valid('self_produced', 'outsourced').default('self_produced'),
        supplierName: Joi.string().allow('', null).default(''),
        quantity: Joi.number().min(1).required(),
        price: Joi.number().min(0).required(),
        total: Joi.number().optional(),
      })
    )
    .min(1)
    .required(),
});

module.exports = schema;

export {};
