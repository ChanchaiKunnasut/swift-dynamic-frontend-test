import { z } from 'zod';

export const SingleRuleSchema = z.object({
    type: z.literal('rule'),
    id: z.string(),
    field: z.string(),
    operator: z.string(),
    value: z.string(),
});

export type RuleNodeType =
    | z.infer<typeof SingleRuleSchema>
    | {
        type: 'group';
        id: string;
        condition: 'AND' | 'OR';
        rules: RuleNodeType[];
    };

export const RuleNodeSchema: z.ZodType<RuleNodeType> = z.lazy(() =>
    z.union([
        SingleRuleSchema,
        z.object({
            type: z.literal('group'),
            id: z.string(),
            condition: z.enum(['AND', 'OR']),
            rules: z.array(RuleNodeSchema),
        }),
    ])
);

export const ProgressiveRolloutSchema = z.object({
    initial: z.object({
        date: z.string().optional(),
        serve: z.string().optional(),
        percentage: z.number().default(0),
    }).default({}),
    end: z.object({
        date: z.string().optional(),
        serve: z.string().optional(),
        percentage: z.number().default(100),
    }).default({}),
});

export const TargetingRuleSchema = z.object({
    id: z.string(),
    name: z.string().min(1, 'Rule name is required'),
    condition: z.enum(['AND', 'OR']).default('AND'),
    rules: z.array(RuleNodeSchema),
    serve: z.string().min(1, 'Serve variation is required'),
    rolloutPercentages: z.record(z.string(), z.number()).optional(),
    progressiveRollout: ProgressiveRolloutSchema.optional(),
});

export const VariationSchema = z.object({
    id: z.string(),
    name: z.string().min(1, 'Variation name is required'),
    value: z.string().min(1, 'Variation value is required'),
});

export const MetadataSchema = z.object({
    id: z.string(),
    key: z.string().min(1, 'Key is required'),
    value: z.string(),
});

export const FlagFormSchema = z.object({
    flagName: z.string().min(1, 'Flag Name is required'),
    disable: z.boolean().default(false),
    trackEvent: z.boolean().default(false),
    variations: z.array(VariationSchema).min(1, 'At least 1 variation is required'),
    targetingRules: z.array(TargetingRuleSchema).default([]),
    defaultServe: z.string().min(1, 'Default serve is required'),
    defaultRolloutPercentages: z.record(z.string(), z.number()).optional(),
    defaultProgressiveRollout: ProgressiveRolloutSchema.optional(),
    metadata: z.array(MetadataSchema).default([]),
});

export const MultiFlagSchema = z.object({
    flags: z.array(FlagFormSchema)
});

export type FlagFormValues = z.infer<typeof FlagFormSchema>;
export type MultiFlagFormValues = z.infer<typeof MultiFlagSchema>;