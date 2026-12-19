import Joi from 'joi';

const cell = Joi.alternatives(Joi.string().allow('').max(20000), Joi.number(), Joi.boolean()).allow(null);

export const bulkUploadSchema = Joi.object({
    dryRun: Joi.boolean().default(false), // check the rows, save nothing
    rows: Joi.array().items(
        Joi.object({ row: Joi.number().integer().min(1).required() }).pattern(Joi.string().max(40), cell)
    ).min(1).max(500).required(),
});
