import React, { useState } from 'react';
import { useForm } from '@tanstack/react-form';
import { zodValidator } from '@tanstack/zod-form-adapter';
import Editor from '@monaco-editor/react';
import yaml from 'yaml';
import toml from '@iarna/toml';
import { FlagFormSchema, type FlagFormValues, MultiFlagSchema, type MultiFlagValues } from './schema';

const ErrorMessage = ({ errors }: { errors: any }) => {
  if (!errors || errors.length === 0) return null;
  return (
    <span className="text-red-400 text-xs mt-1 block">
      {errors.map((err: any) => err.message || err).join(', ')}
    </span>
  );
};

const operatorMap: Record<string, string> = {
  'Equals To': 'eq',
  'Not Equals To': 'neq',
  'Less Than': 'lt',
  'Greater Than': 'gt',
  'Less Than Equal To': 'lte',
  'Greater Than Equal To': 'gte',
  'Contains': 'contains',
  'Starts With': 'startsWith',
  'Ends With': 'endsWith',
  'In a List': 'in',
  'Present': 'pr',
  'Not': 'not'
};

const buildQueryString = (rules: any[], condition: string, isRoot = true): string => {
  if (!rules || rules.length === 0) return '';
  const parts = rules.map((r) => {
    if (r.type === 'rule') {
      if (!r.field && !r.value) return '';

      const op = operatorMap[r.operator] || r.operator;

      return `${r.field} ${op} ${r.value}`;
    }
    if (r.type === 'group') {
      return buildQueryString(r.rules, r.condition, false);
    }
    return '';
  }).filter((p) => p !== '');

  const joined = parts.join(` ${condition.toLowerCase()} `);
  if (!joined) return '""';
  return isRoot ? joined : `(${joined})`;
};

const LivePreview = ({ data }: { data: MultiFlagValues }) => {
  const [format, setFormat] = useState<'YAML' | 'JSON' | 'TOML'>('YAML');

  const formattedData = {} as any;

  data.flags.forEach((flag) => {
    let defaultRuleObj: any = {};
    if (flag.defaultServe === 'a percentage rollout') {
      defaultRuleObj = { percentage: flag.defaultRolloutPercentages || {} };
    } else if (flag.defaultServe === 'a progressive rollout') {
      defaultRuleObj = {
        progressiveRollout: {
          initial: { variation: flag.defaultProgressiveRollout?.initial?.serve || '', percentage: flag.defaultProgressiveRollout?.initial?.percentage ?? 0, date: flag.defaultProgressiveRollout?.initial?.date ? new Date(flag.defaultProgressiveRollout.initial.date).toISOString() : '' },
          end: { variation: flag.defaultProgressiveRollout?.end?.serve || '', percentage: flag.defaultProgressiveRollout?.end?.percentage ?? 100, date: flag.defaultProgressiveRollout?.end?.date ? new Date(flag.defaultProgressiveRollout.end.date).toISOString() : '' }
        }
      };
    } else {
      defaultRuleObj = { variation: flag.defaultServe };
    }

    const metaObj = flag.metadata?.reduce((acc, curr) => { if (curr.key) acc[curr.key] = curr.value; return acc; }, {} as Record<string, string>);

    formattedData[flag.flagName || 'untitled-flag'] = {
      ...(flag.disable === true && { disable: true }),
      ...(flag.trackEvent === false && { trackEvents: false }),
      variations: flag.variations.reduce((acc, curr) => {
        if (curr.name) acc[curr.name] = curr.value === 'true' ? true : curr.value === 'false' ? false : curr.value;
        return acc;
      }, {} as Record<string, any>),
      targeting: flag.targetingRules.map((rule) => {
        const queryStr = buildQueryString(rule.rules, rule.condition, true);
        const baseRule = { name: rule.name, query: queryStr === '""' ? "" : queryStr };
        if (rule.serve === 'a percentage rollout') return { ...baseRule, percentage: rule.rolloutPercentages || {} };
        if (rule.serve === 'a progressive rollout') {
          return {
            ...baseRule,
            progressiveRollout: {
              initial: { variation: rule.progressiveRollout?.initial?.serve || '', percentage: rule.progressiveRollout?.initial?.percentage ?? 0, date: rule.progressiveRollout?.initial?.date ? new Date(rule.progressiveRollout.initial.date).toISOString() : '' },
              end: { variation: rule.progressiveRollout?.end?.serve || '', percentage: rule.progressiveRollout?.end?.percentage ?? 100, date: rule.progressiveRollout?.end?.date ? new Date(rule.progressiveRollout.end.date).toISOString() : '' }
            }
          };
        }
        return { ...baseRule, variation: rule.serve };
      }),
      defaultRule: defaultRuleObj,
      ...(Object.keys(metaObj || {}).length > 0 && { metadata: metaObj })
    };
  });

  let displayString = '';
  let editorLanguage = 'yaml';

  try {
    if (format === 'JSON') {
      displayString = JSON.stringify(formattedData, null, 2);
      editorLanguage = 'json';
    } else if (format === 'YAML') {
      displayString = yaml.stringify(formattedData);
      editorLanguage = 'yaml';
    } else if (format === 'TOML') {
      displayString = toml.stringify(formattedData as any);
      editorLanguage = 'toml';
    }
  } catch (error) {
    displayString = '# Error formatting data';
  }

  return (
    <div className="h-full w-full bg-[#1e1e1e] rounded-lg overflow-hidden border border-gray-700 flex flex-col shadow-lg">
      <div className="bg-[#2d2d2d] px-4 py-2 border-b border-gray-700 flex justify-between items-center">
        <select
          value={format}
          onChange={(e) => setFormat(e.target.value as any)}
          className="bg-[#1e1e1e] text-gray-300 text-sm border border-gray-600 rounded px-3 py-1 cursor-pointer focus:outline-none focus:border-teal-500"
        >
          <option value="YAML">YAML</option>
          <option value="JSON">JSON</option>
          <option value="TOML">TOML</option>
        </select>
      </div>
      <div className="flex-1 py-2">
        <Editor
          height="100%"
          language={editorLanguage}
          theme="vs-dark"
          value={displayString}
          options={{ readOnly: true, minimap: { enabled: false }, fontSize: 13, scrollBeyondLastLine: false }}
        />
      </div>
    </div>
  );
};

const RecursiveRuleNode = ({ form, path, removeSelf }: { form: any; path: string; removeSelf: () => void }) => {
  return (
    <form.Field name={path}>
      {(field: any) => {
        const node = field.state.value;
        if (!node) return null;

        if (node.type === 'rule') {
          return (
            <div className="flex gap-3 items-center group">
              <div className="text-gray-500 text-xl cursor-grab leading-none">⋮⋮</div>
              <form.Field name={`${path}.field`}>
                {(f: any) => (
                  <input
                    placeholder="Field"
                    value={f.state.value}
                    onChange={(e) => f.handleChange(e.target.value)}
                    className="flex-1 bg-[#333333] border border-gray-600 rounded p-2 text-sm focus:border-teal-500 focus:outline-none"
                  />
                )}
              </form.Field>
              <form.Field name={`${path}.operator`}>
                {(f: any) => (
                  <select
                    value={f.state.value}
                    onChange={(e) => f.handleChange(e.target.value)}
                    className="w-[190px] bg-[#333333] border border-gray-600 rounded p-2 text-sm text-gray-300 focus:border-teal-500 focus:outline-none"
                  >
                    <option value="Equals To">Equals To</option>
                    <option value="Not Equals To">Not Equals To</option>
                    <option value="Less Than">Less Than</option>
                    <option value="Greater Than">Greater Than</option>
                    <option value="Less Than Equal To">Less Than Equal To</option>
                    <option value="Greater Than Equal To">Greater Than Equal To</option>
                    <option value="Contains">Contains</option>
                    <option value="Starts With">Starts With</option>
                    <option value="Ends With">Ends With</option>
                    <option value="In a List">In a List</option>
                    <option value="Present">Present</option>
                    <option value="Not">Not</option>
                  </select>
                )}
              </form.Field>
              <form.Field name={`${path}.value`}>
                {(f: any) => (
                  <input
                    placeholder="Value"
                    value={f.state.value}
                    onChange={(e) => f.handleChange(e.target.value)}
                    className="flex-1 bg-[#333333] border border-gray-600 rounded p-2 text-sm focus:border-teal-500 focus:outline-none"
                  />
                )}
              </form.Field>
              <button
                type="button"
                onClick={removeSelf}
                className="w-6 h-6 flex items-center justify-center bg-[#444] border border-gray-500 text-teal-400 rounded-full hover:bg-teal-500 hover:text-white transition-colors"
              >
                -
              </button>
            </div>
          );
        }

        if (node.type === 'group') {
          return (
            <div className="border border-[#4b5563] rounded-md p-4 bg-[#2b2b36] relative mt-2">
              <div className="flex gap-2 items-center mb-4">
                <form.Field name={`${path}.condition`}>
                  {(f: any) => (
                    <select
                      value={f.state.value}
                      onChange={(e) => f.handleChange(e.target.value)}
                      className="bg-[#3f3f46] border border-gray-600 rounded p-1.5 text-sm text-gray-300 focus:outline-none"
                    >
                      <option value="AND">AND</option>
                      <option value="OR">OR</option>
                    </select>
                  )}
                </form.Field>
                <form.Field name={`${path}.rules`} mode="array">
                  {(rulesField: any) => (
                    <>
                      <button
                        type="button"
                        onClick={() => rulesField.pushValue({ type: 'rule', id: Date.now().toString(), field: '', operator: 'Equals To', value: '' })}
                        className="text-xs bg-[#4b5563] hover:bg-[#6b7280] text-white py-1.5 px-3 rounded transition-colors"
                      >
                        +Rule
                      </button>
                      <button
                        type="button"
                        onClick={() => rulesField.pushValue({ type: 'group', id: Date.now().toString(), condition: 'AND', rules: [{ type: 'rule', id: Date.now().toString() + '-sub', field: '', operator: 'Equals To', value: '' }] })}
                        className="text-xs bg-[#4b5563] hover:bg-[#6b7280] text-white py-1.5 px-3 rounded transition-colors"
                      >
                        +Group
                      </button>
                    </>
                  )}
                </form.Field>
                <button
                  type="button"
                  onClick={removeSelf}
                  className="absolute right-[-12px] top-[24px] transform -translate-y-1/2 w-6 h-6 bg-[#6ee7b7] rounded-full text-[#1e1e1e] flex items-center justify-center font-bold shadow-md hover:bg-[#34d399] transition-colors z-10"
                >
                  ×
                </button>
              </div>

              <form.Field name={`${path}.rules`} mode="array">
                {(rulesField: any) => (
                  <div className="space-y-3">
                    {rulesField.state.value.map((_: any, index: number) => (
                      <RecursiveRuleNode key={_.id} form={form} path={`${path}.rules[${index}]`} removeSelf={() => rulesField.removeValue(index)} />
                    ))}
                  </div>
                )}
              </form.Field>
            </div>
          );
        }

        return null;
      }}
    </form.Field>
  );
};

const SingleFlagEditor = ({ form, flagIndex, isMultiple }: { form: any; flagIndex: number; isMultiple: boolean }) => {
  const pathPrefix = `flags[${flagIndex}]`;

  const [contextStr, setContextStr] = useState(`{\n  "key": "aae1cb41-c3cb-4753-a117-031ddc958e81",\n  "custom": {\n    "anonymous": true,\n    "firstname": "John",\n    "lastname": "Doe",\n    "email": "john.doe@gofeatureflag.org",\n    "company": "GO Feature Flag"\n  }\n}`);
  const [evalResult, setEvalResult] = useState<any>(null);

  const handleEvaluate = () => {
    try {
      const ctx = JSON.parse(contextStr);
      const flagData = form.getFieldValue(`flags[${flagIndex}]`);

      const getVal = (field: string) => ctx[field] !== undefined ? ctx[field] : ctx.custom?.[field];

      let matchedVariation = null;
      let reason = 'STATIC';

      for (const rule of flagData.targetingRules) {
        const evaluateNode = (node: any): boolean => {
          if (node.type === 'rule') {
            const val = String(getVal(node.field));
            const target = String(node.value);
            switch (node.operator) {
              case 'Equals To': return val === target;
              case 'Not Equals To': return val !== target;
              case 'Contains': return val.includes(target);
              default: return false;
            }
          } else if (node.type === 'group') {
            if (node.condition === 'AND') return node.rules.every(evaluateNode);
            if (node.condition === 'OR') return node.rules.some(evaluateNode);
          }
          return false;
        };

        const nodeMatches = rule.rules.map(evaluateNode);
        const rulePasses = rule.condition === 'AND' ? nodeMatches.every(Boolean) : nodeMatches.some(Boolean);

        if (rulePasses) {
          matchedVariation = rule.serve;
          reason = `Target match: ${rule.name}`;
          break;
        }
      }

      if (!matchedVariation) {
        matchedVariation = flagData.defaultServe;
        reason = 'STATIC (Default Rule)';
      }

      if (matchedVariation.includes('rollout')) matchedVariation = 'Rollout Evaluation';

      const variationObj = flagData.variations.find((v: any) => v.name === matchedVariation);
      const value = variationObj ? variationObj.value : 'N/A';

      setEvalResult({ value, variationType: matchedVariation, reason, failed: false });
    } catch (e: any) {
      setEvalResult({ failed: true, error: 'Invalid Context Format' });
    }
  };

  return (
    <div className={`space-y-10 ${isMultiple && flagIndex > 0 ? 'mt-16 pt-10 border-t border-gray-700' : ''}`}>
      {/* Metadata */}
      <div className="grid grid-cols-12 gap-6 items-start bg-[#1e1e1e] p-6 rounded-lg border border-gray-700 relative">
        <form.Field
          name={`${pathPrefix}.flagName`}
          children={(field) => (
            <div className="col-span-6">
              <label className="block text-xs text-gray-400 mb-1">Flag Name</label>
              <input
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                className="w-full bg-[#2d2d2d] border border-gray-600 rounded p-2 text-sm focus:border-teal-500 focus:outline-none"
              />
              <ErrorMessage errors={field.state.meta.errors} />
            </div>
          )}
        />
        <div className="col-span-6 flex gap-6 mt-6 justify-end">
          <form.Field
            name={`${pathPrefix}.disable`}
            children={(field) => (
              <div className="flex items-center gap-3">
                <span className="text-sm">Disable</span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" checked={field.state.value} onChange={(e) => field.handleChange(e.target.checked)} className="sr-only peer" />
                  <div className="w-11 h-6 bg-[#3f3f46] rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-gray-300 after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-red-500 peer-checked:after:bg-white"></div>
                </label>
              </div>
            )}
          />
          <form.Field
            name={`${pathPrefix}.trackEvent`}
            children={(field) => (
              <div className="flex items-center gap-3">
                <span className="text-sm">Track event</span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input type="checkbox" checked={field.state.value} onChange={(e) => field.handleChange(e.target.checked)} className="sr-only peer" />
                  <div className="w-11 h-6 bg-[#3f3f46] rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-gray-300 after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-teal-500 peer-checked:after:bg-white"></div>
                </label>
              </div>
            )}
          />
        </div>
      </div>

      {/* Variations */}
      <section>
        <h2 className="text-xl font-bold text-white mb-4">Variations</h2>
        <form.Field
          name={`${pathPrefix}.variations`}
          mode="array"
          children={(field) => (
            <div className="space-y-4">
              {field.state.value.map((_, index) => (
                <div key={index} className="flex gap-4 items-start">
                  <div className="w-3 h-3 rounded-full bg-green-500 mt-3 flex-shrink-0"></div>
                  <form.Field
                    name={`${pathPrefix}.variations[${index}].name`}
                    children={(subField) => (
                      <div className="flex-1">
                        <label className="block text-xs text-gray-500 mb-1">Name</label>
                        <input
                          value={subField.state.value}
                          onChange={(e) => subField.handleChange(e.target.value)}
                          className="w-full bg-[#1e1e1e] border border-gray-600 rounded p-2 text-sm focus:border-teal-500 focus:outline-none"
                        />
                        <ErrorMessage errors={subField.state.meta.errors} />
                      </div>
                    )}
                  />
                  <form.Field
                    name={`${pathPrefix}.variations[${index}].value`}
                    children={(subField) => (
                      <div className="flex-1">
                        <label className="block text-xs text-gray-500 mb-1">Flag Value</label>
                        <input
                          value={subField.state.value}
                          onChange={(e) => subField.handleChange(e.target.value)}
                          className="w-full bg-[#1e1e1e] border border-gray-600 rounded p-2 text-sm focus:border-teal-500 focus:outline-none"
                        />
                        <ErrorMessage errors={subField.state.meta.errors} />
                      </div>
                    )}
                  />
                  <button
                    type="button"
                    onClick={() => field.removeValue(index)}
                    className="mt-5 w-8 h-8 flex items-center justify-center bg-[#2d2d2d] border border-gray-600 text-teal-400 rounded-full hover:bg-red-900 hover:text-red-400 transition-colors"
                  >
                    -
                  </button>
                </div>
              ))}
              <ErrorMessage errors={field.state.meta.errors} />
              <button
                type="button"
                onClick={() => field.pushValue({ id: Date.now().toString(), name: '', value: '' })}
                className="w-8 h-8 flex items-center justify-center bg-teal-500/20 text-teal-400 rounded-full hover:bg-teal-500/40 transition-colors mt-2"
              >
                +
              </button>
            </div>
          )}
        />
      </section>

      {/* Targeting Rules */}
      <section>
        <h2 className="text-xl font-bold text-white mb-4">Target specific users</h2>
        <form.Field
          name={`${pathPrefix}.targetingRules`}
          mode="array"
          children={(rulesField) => (
            <div className="space-y-8">
              {rulesField.state.value.map((rule: any, ruleIndex: number) => (
                <div key={rule.id} className="border border-teal-500/40 rounded-lg p-5 bg-[#1e1e1e] relative">

                  <div className="mb-6">
                    <form.Field
                      name={`${pathPrefix}.targetingRules[${ruleIndex}].name`}
                      children={(nameField) => (
                        <div>
                          <label className="block text-xs text-gray-500 mb-1">Rule name</label>
                          <input
                            value={nameField.state.value}
                            onChange={(e) => nameField.handleChange(e.target.value)}
                            className="w-full bg-transparent border-none text-xl text-white focus:outline-none"
                          />
                          <ErrorMessage errors={nameField.state.meta.errors} />
                        </div>
                      )}
                    />
                  </div>

                  <div className="border border-[#4b5563] rounded-md p-4 bg-[#25252b]">
                    <div className="flex gap-2 items-center mb-4">
                      <form.Field name={`${pathPrefix}.targetingRules[${ruleIndex}].condition`}>
                        {(f) => (
                          <select
                            value={f.state.value}
                            onChange={(e) => f.handleChange(e.target.value)}
                            className="bg-[#3f3f46] border border-gray-600 rounded p-1.5 text-sm text-gray-300 focus:outline-none"
                          >
                            <option value="AND">AND</option>
                            <option value="OR">OR</option>
                          </select>
                        )}
                      </form.Field>
                      <form.Field name={`${pathPrefix}.targetingRules[${ruleIndex}].rules`} mode="array">
                        {(subRulesField) => (
                          <>
                            <button
                              type="button"
                              onClick={() => subRulesField.pushValue({ type: 'rule', id: Date.now().toString(), field: '', operator: 'Equals To', value: '' })}
                              className="text-xs bg-[#4b5563] hover:bg-[#6b7280] text-white py-1.5 px-3 rounded transition-colors"
                            >
                              +Rule
                            </button>
                            <button
                              type="button"
                              onClick={() => subRulesField.pushValue({ type: 'group', id: Date.now().toString(), condition: 'AND', rules: [{ type: 'rule', id: Date.now().toString() + '-sub', field: '', operator: 'Equals To', value: '' }] })}
                              className="text-xs bg-[#4b5563] hover:bg-[#6b7280] text-white py-1.5 px-3 rounded transition-colors"
                            >
                              +Group
                            </button>
                          </>
                        )}
                      </form.Field>
                    </div>

                    <form.Field name={`${pathPrefix}.targetingRules[${ruleIndex}].rules`} mode="array">
                      {(subRulesField) => (
                        <div className="space-y-3">
                          {subRulesField.state.value.map((_: any, subIndex: number) => (
                            <RecursiveRuleNode
                              key={_.id}
                              form={form}
                              path={`${pathPrefix}.targetingRules[${ruleIndex}].rules[${subIndex}]`}
                              removeSelf={() => subRulesField.removeValue(subIndex)}
                            />
                          ))}
                        </div>
                      )}
                    </form.Field>
                  </div>

                  {/* Serve Dropdown */}
                  <div className="mt-6 flex flex-col gap-2">
                    <div className="flex items-center gap-3">
                      <span className="text-sm">Serve</span>
                      <form.Field
                        name={`${pathPrefix}.targetingRules[${ruleIndex}].serve`}
                        children={(serveField) => (
                          <select
                            value={serveField.state.value}
                            onChange={(e) => serveField.handleChange(e.target.value)}
                            className="bg-[#2d2d2d] border border-gray-600 rounded p-2 text-sm text-gray-300 w-56 focus:border-teal-500 focus:outline-none"
                          >
                            <form.Subscribe
                              selector={(state) => state.values.flags[flagIndex].variations}
                              children={(variations) => (
                                <>
                                  {variations.map((v: any) => (
                                    <option key={v.id} value={v.name}>🟢 {v.name || 'Unnamed'}</option>
                                  ))}
                                  <option value="a percentage rollout">↗️ a percentage rollout</option>
                                  <option value="a progressive rollout">↗️ a progressive rollout</option>
                                </>
                              )}
                            />
                          </select>
                        )}
                      />
                    </div>

                    <form.Field
                      name={`${pathPrefix}.targetingRules[${ruleIndex}].serve`}
                      children={(serveField) => {
                        if (serveField.state.value === 'a progressive rollout') {
                          return (
                            <div className="mt-2 text-sm text-gray-300">
                              <p className="text-xs text-gray-400 mb-5 italic leading-relaxed">
                                A progressive rollout allows you to increase the percentage of your flag over time.<br />
                                You can select a release ramp where the percentage of your flag will increase progressively between the start date and the end date.
                              </p>

                              <div className="space-y-5">
                                <div className="flex items-center gap-3">
                                  <span className="w-[85px]">Start on the</span>
                                  <form.Field
                                    name={`${pathPrefix}.targetingRules[${ruleIndex}].progressiveRollout.initial.date`}
                                    children={(f) => (
                                      <input type="datetime-local" value={f.state.value || ''} onChange={(e) => f.handleChange(e.target.value)} className="bg-[#2d2d2d] border border-gray-600 rounded p-1.5 text-sm text-gray-300 focus:border-teal-500 focus:outline-none w-[220px]" />
                                    )}
                                  />
                                  <span>and serve</span>
                                  <form.Field
                                    name={`${pathPrefix}.targetingRules[${ruleIndex}].progressiveRollout.initial.serve`}
                                    children={(f) => (
                                      <select value={f.state.value || ''} onChange={(e) => f.handleChange(e.target.value)} className="bg-[#2d2d2d] border border-gray-600 rounded p-1.5 text-sm text-gray-300 focus:border-teal-500 focus:outline-none w-[140px]">
                                        <form.Subscribe
                                          selector={(state) => state.values.flags[flagIndex].variations}
                                          children={(variations) => (
                                            <>
                                              <option value="">Select...</option>
                                              {variations.map((v: any) => (<option key={v.id} value={v.name}>🟢 {v.name || 'Unnamed'}</option>))}
                                            </>
                                          )}
                                        />
                                      </select>
                                    )}
                                  />
                                  <span>to</span>
                                  <form.Field
                                    name={`${pathPrefix}.targetingRules[${ruleIndex}].progressiveRollout.initial.percentage`}
                                    children={(f) => (
                                      <div className="flex items-center gap-2">
                                        <input type="number" min="0" max="100" value={f.state.value ?? 0} onChange={(e) => f.handleChange(Number(e.target.value))} className="w-16 bg-[#2d2d2d] border border-gray-600 rounded p-1.5 text-center focus:border-teal-500 focus:outline-none" />
                                        <span>%</span>
                                      </div>
                                    )}
                                  />
                                </div>

                                <div className="flex items-center gap-3">
                                  <span className="w-[85px]">Stop on the</span>
                                  <form.Field
                                    name={`${pathPrefix}.targetingRules[${ruleIndex}].progressiveRollout.end.date`}
                                    children={(f) => (
                                      <input type="datetime-local" value={f.state.value || ''} onChange={(e) => f.handleChange(e.target.value)} className="bg-[#2d2d2d] border border-gray-600 rounded p-1.5 text-sm text-gray-300 focus:border-teal-500 focus:outline-none w-[220px]" />
                                    )}
                                  />
                                  <span>and serve</span>
                                  <form.Field
                                    name={`${pathPrefix}.targetingRules[${ruleIndex}].progressiveRollout.end.serve`}
                                    children={(f) => (
                                      <select value={f.state.value || ''} onChange={(e) => f.handleChange(e.target.value)} className="bg-[#2d2d2d] border border-gray-600 rounded p-1.5 text-sm text-gray-300 focus:border-teal-500 focus:outline-none w-[140px]">
                                        <form.Subscribe
                                          selector={(state) => state.values.flags[flagIndex].variations}
                                          children={(variations) => (
                                            <>
                                              <option value="">Select...</option>
                                              {variations.map((v: any) => (<option key={v.id} value={v.name}>🟢 {v.name || 'Unnamed'}</option>))}
                                            </>
                                          )}
                                        />
                                      </select>
                                    )}
                                  />
                                  <span>to</span>
                                  <form.Field
                                    name={`${pathPrefix}.targetingRules[${ruleIndex}].progressiveRollout.end.percentage`}
                                    children={(f) => (
                                      <div className="flex items-center gap-2">
                                        <input type="number" min="0" max="100" value={f.state.value ?? 100} onChange={(e) => f.handleChange(Number(e.target.value))} className="w-16 bg-[#2d2d2d] border border-gray-600 rounded p-1.5 text-center focus:border-teal-500 focus:outline-none" />
                                        <span>%</span>
                                      </div>
                                    )}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        }

                        if (serveField.state.value === 'a percentage rollout') {
                          return (
                            <div className="mt-2 text-sm text-gray-300">
                              <p className="text-xs text-gray-400 mb-4 italic leading-relaxed">
                                A percentage rollout means that your users are divided in different buckets and you serve different variations to them. Note that a user will always have the same variation.
                              </p>
                              <form.Subscribe
                                selector={(state) => state.values.flags[flagIndex].variations}
                                children={(variations) => (
                                  <div className="space-y-3">
                                    {variations.map((v: any) => (
                                      <div key={v.id} className="flex items-center gap-3">
                                        <form.Field
                                          name={`${pathPrefix}.targetingRules[${ruleIndex}].rolloutPercentages.${v.name}`}
                                          children={(pctField) => (
                                            <div className="flex items-center gap-2">
                                              <input type="number" min="0" max="100" value={pctField.state.value || ''} onChange={(e) => pctField.handleChange(Number(e.target.value))} className="w-20 bg-[#2d2d2d] border border-gray-600 rounded p-1.5 text-center focus:border-teal-500 focus:outline-none" />
                                              <span>% 🟢 {v.name}</span>
                                            </div>
                                          )}
                                        />
                                      </div>
                                    ))}
                                  </div>
                                )}
                              />
                            </div>
                          );
                        }

                        return null;
                      }}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => rulesField.removeValue(ruleIndex)}
                    className="absolute right-[-14px] top-[50%] transform -translate-y-1/2 w-7 h-7 bg-[#6ee7b7] rounded-full text-[#1e1e1e] flex items-center justify-center font-bold shadow-lg hover:bg-[#34d399] transition-colors z-10"
                  >
                    ×
                  </button>
                </div>
              ))}

              <div className="flex items-center gap-2 text-sm text-gray-400">
                <button
                  type="button"
                  onClick={() => rulesField.pushValue({
                    id: Date.now().toString(),
                    name: `Rule ${rulesField.state.value.length + 1}`,
                    condition: 'AND',
                    rules: [{ type: 'rule', id: Date.now().toString() + '-sub', field: '', operator: 'Equals To', value: '' }],
                    serve: 'Variation_1'
                  })}
                  className="w-8 h-8 flex items-center justify-center bg-teal-500/20 text-teal-400 rounded-full hover:bg-teal-500/40 transition-colors"
                >
                  +
                </button>
                {rulesField.state.value.length === 0 && <span>Add Rule</span>}
              </div>
            </div>
          )}
        />
      </section>

      {/* Default Serve */}
      <section>
        <h2 className="text-xl font-bold text-white mb-4">Default</h2>
        <div className="border border-teal-500/30 rounded-lg p-5 bg-[#1e1e1e] flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <span className="text-sm">Serve</span>
            <form.Field
              name={`${pathPrefix}.defaultServe`}
              children={(field) => (
                <select
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  className="bg-[#2d2d2d] border border-gray-600 rounded p-2 text-sm text-gray-300 w-56 focus:border-teal-500 focus:outline-none"
                >
                  <form.Subscribe
                    selector={(state) => state.values.flags[flagIndex].variations}
                    children={(variations) => (
                      <>
                        {variations.map((v: any) => (
                          <option key={v.id} value={v.name}>🟢 {v.name || 'Unnamed'}</option>
                        ))}
                        <option value="a percentage rollout">↗️ a percentage rollout</option>
                        <option value="a progressive rollout">↗️ a progressive rollout</option>
                      </>
                    )}
                  />
                </select>
              )}
            />
          </div>

          <form.Field
            name={`${pathPrefix}.defaultServe`}
            children={(serveField) => {

              if (serveField.state.value === 'a progressive rollout') {
                return (
                  <div className="mt-2 text-sm text-gray-300">
                    <p className="text-xs text-gray-400 mb-5 italic leading-relaxed">
                      A progressive rollout allows you to increase the percentage of your flag over time.<br />
                      You can select a release ramp where the percentage of your flag will increase progressively between the start date and the end date.
                    </p>
                    <div className="space-y-5">
                      <div className="flex items-center gap-3">
                        <span className="w-[85px]">Start on the</span>
                        <form.Field
                          name={`${pathPrefix}.defaultProgressiveRollout.initial.date`}
                          children={(f) => (
                            <input type="datetime-local" value={f.state.value || ''} onChange={(e) => f.handleChange(e.target.value)} className="bg-[#2d2d2d] border border-gray-600 rounded p-1.5 text-sm text-gray-300 focus:border-teal-500 focus:outline-none w-[220px]" />
                          )}
                        />
                        <span>and serve</span>
                        <form.Field
                          name={`${pathPrefix}.defaultProgressiveRollout.initial.serve`}
                          children={(f) => (
                            <select value={f.state.value || ''} onChange={(e) => f.handleChange(e.target.value)} className="bg-[#2d2d2d] border border-gray-600 rounded p-1.5 text-sm text-gray-300 focus:border-teal-500 focus:outline-none w-[140px]">
                              <form.Subscribe selector={(state) => state.values.flags[flagIndex].variations} children={(variations) => (
                                <><option value="">Select...</option>{variations.map((v: any) => (<option key={v.id} value={v.name}>🟢 {v.name || 'Unnamed'}</option>))}</>
                              )} />
                            </select>
                          )}
                        />
                        <span>to</span>
                        <form.Field
                          name={`${pathPrefix}.defaultProgressiveRollout.initial.percentage`}
                          children={(f) => (
                            <div className="flex items-center gap-2">
                              <input type="number" min="0" max="100" value={f.state.value ?? 0} onChange={(e) => f.handleChange(Number(e.target.value))} className="w-16 bg-[#2d2d2d] border border-gray-600 rounded p-1.5 text-center focus:border-teal-500 focus:outline-none" />
                              <span>%</span>
                            </div>
                          )}
                        />
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="w-[85px]">Stop on the</span>
                        <form.Field
                          name={`${pathPrefix}.defaultProgressiveRollout.end.date`}
                          children={(f) => (
                            <input type="datetime-local" value={f.state.value || ''} onChange={(e) => f.handleChange(e.target.value)} className="bg-[#2d2d2d] border border-gray-600 rounded p-1.5 text-sm text-gray-300 focus:border-teal-500 focus:outline-none w-[220px]" />
                          )}
                        />
                        <span>and serve</span>
                        <form.Field
                          name={`${pathPrefix}.defaultProgressiveRollout.end.serve`}
                          children={(f) => (
                            <select value={f.state.value || ''} onChange={(e) => f.handleChange(e.target.value)} className="bg-[#2d2d2d] border border-gray-600 rounded p-1.5 text-sm text-gray-300 focus:border-teal-500 focus:outline-none w-[140px]">
                              <form.Subscribe selector={(state) => state.values.flags[flagIndex].variations} children={(variations) => (
                                <><option value="">Select...</option>{variations.map((v: any) => (<option key={v.id} value={v.name}>🟢 {v.name || 'Unnamed'}</option>))}</>
                              )} />
                            </select>
                          )}
                        />
                        <span>to</span>
                        <form.Field
                          name={`${pathPrefix}.defaultProgressiveRollout.end.percentage`}
                          children={(f) => (
                            <div className="flex items-center gap-2">
                              <input type="number" min="0" max="100" value={f.state.value ?? 100} onChange={(e) => f.handleChange(Number(e.target.value))} className="w-16 bg-[#2d2d2d] border border-gray-600 rounded p-1.5 text-center focus:border-teal-500 focus:outline-none" />
                              <span>%</span>
                            </div>
                          )}
                        />
                      </div>
                    </div>
                  </div>
                );
              }

              if (serveField.state.value === 'a percentage rollout') {
                return (
                  <div className="mt-2 text-sm text-gray-300">
                    <p className="text-xs text-gray-400 mb-6 italic leading-relaxed">
                      A percentage rollout means that your users are divided in different buckets and you serve different variations to them. Note that a user will always have the same variation.
                    </p>
                    <form.Subscribe
                      selector={(state) => state.values.flags[flagIndex].variations}
                      children={(variations) => (
                        <div className="space-y-4">
                          {variations.map((v: any, idx: number) => (
                            <div key={v.id} className="flex items-center gap-3">
                              <form.Field
                                name={`${pathPrefix}.defaultRolloutPercentages.${v.name}`}
                                children={(pctField) => (
                                  <div className="flex items-center gap-2">
                                    <div className="text-gray-500 mr-1">•</div>
                                    <input
                                      type="number"
                                      min="0"
                                      max="100"
                                      value={pctField.state.value || ''}
                                      onChange={(e) => pctField.handleChange(Number(e.target.value))}
                                      className="w-16 bg-[#2d2d2d] border border-gray-600 rounded p-1.5 text-center focus:border-teal-500 focus:outline-none"
                                    />
                                    <span>%</span>
                                    <span className="ml-1">{idx === 0 ? '🟢' : '🟠'} {v.name}</span>
                                  </div>
                                )}
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    />

                    <form.Subscribe
                      selector={(state) => {
                        const percentages = state.values.flags[flagIndex].defaultRolloutPercentages || {};
                        return Object.values(percentages).reduce((sum: number, val: unknown) => sum + (Number(val) || 0), 0);
                      }}
                      children={(total) => (
                        <div className="mt-8">
                          <div className="flex items-center gap-3">
                            <div className="flex-1 h-3 bg-[#333] rounded-full overflow-hidden flex">
                              <div
                                className="h-full bg-blue-500 transition-all duration-300"
                                style={{ width: `${Math.min(total, 100)}%` }}
                              ></div>
                            </div>
                            <span className="text-xs text-gray-400 w-8">{total}%</span>
                          </div>
                          {total > 100 && <p className="text-red-400 text-xs mt-2">The total percentage cannot be more than 100%</p>}
                        </div>
                      )}
                    />
                  </div>
                );
              }

              return null;
            }}
          />
        </div>
      </section>

      {/* Metadata Section */}
      <section>
        <h2 className="text-xl font-bold text-white mb-1">Metadata</h2>
        <p className="text-sm text-gray-400 mb-4">Add new metadata to your flag</p>
        <form.Field
          name={`${pathPrefix}.metadata`}
          mode="array"
          children={(field) => (
            <div className="space-y-3">
              {field.state.value.map((_, index) => (
                <div key={index} className="flex gap-4 items-start">
                  <form.Field
                    name={`${pathPrefix}.metadata[${index}].key`}
                    children={(subField) => (
                      <div className="flex-1 max-w-[200px]">
                        <label className="block text-xs text-gray-500 mb-1">Key</label>
                        <input value={subField.state.value} onChange={(e) => subField.handleChange(e.target.value)} className="w-full bg-[#2d2d2d] border border-gray-600 rounded p-2 text-sm focus:border-teal-500 focus:outline-none" />
                        <ErrorMessage errors={subField.state.meta.errors} />
                      </div>
                    )}
                  />
                  <form.Field
                    name={`${pathPrefix}.metadata[${index}].value`}
                    children={(subField) => (
                      <div className="flex-1 max-w-[200px]">
                        <label className="block text-xs text-gray-500 mb-1">Value</label>
                        <input value={subField.state.value} onChange={(e) => subField.handleChange(e.target.value)} className="w-full bg-[#2d2d2d] border border-gray-600 rounded p-2 text-sm focus:border-teal-500 focus:outline-none" />
                      </div>
                    )}
                  />
                  <button type="button" onClick={() => field.removeValue(index)} className="mt-6 w-8 h-8 flex items-center justify-center bg-[#2d2d2d] border border-gray-600 text-teal-400 rounded-full hover:bg-red-900 hover:text-red-400 transition-colors flex-shrink-0">-</button>
                </div>
              ))}
              <button type="button" onClick={() => field.pushValue({ id: Date.now().toString(), key: '', value: '' })} className="w-8 h-8 flex items-center justify-center bg-teal-500/20 text-teal-400 rounded-full hover:bg-teal-500/40 transition-colors mt-2">+</button>
            </div>
          )}
        />
      </section>

      {/* Test Flag Section */}
      <section className="pt-6">
        <h2 className="text-xl font-bold text-white mb-4">Test your flag</h2>
        <div className="flex gap-6 items-stretch">
          <div className="flex-[1.5] flex flex-col">
            <label className="block text-sm font-bold text-white mb-2">Evaluation Context</label>
            <textarea
              className="w-full h-56 bg-[#333] border border-gray-600 rounded-lg p-4 text-xs text-gray-300 font-mono resize-none focus:border-teal-500 focus:outline-none leading-relaxed"
              value={contextStr}
              onChange={(e) => setContextStr(e.target.value)}
            />
          </div>

          <div className="flex flex-col justify-center items-center px-4">
            <button type="button" onClick={handleEvaluate} className="bg-[#4b5563] hover:bg-[#6b7280] text-gray-200 text-xs px-4 py-2 rounded shadow transition-colors">
              Evaluate Flag
            </button>
          </div>

          <div className="flex-1 flex flex-col justify-center">
            <h3 className="text-sm font-bold text-white mb-4">Flag evaluation Details</h3>
            {evalResult ? (
              evalResult.failed ? (
                <ul className="text-sm text-red-400 space-y-2 list-disc pl-5">
                  <li>Failed: true</li>
                  <li>Error Code: {evalResult.error}</li>
                </ul>
              ) : (
                <ul className="text-sm text-gray-300 space-y-2 list-disc pl-5">
                  <li>Value: <span className="text-white">{evalResult.value}</span></li>
                  <li>Variation Type: <span className="text-white">{evalResult.variationType}</span></li>
                  <li>Reason: <span className="text-white">{evalResult.reason}</span></li>
                  <li>Failed: false</li>
                  <li>Error Code:</li>
                  <li>Track Events:</li>
                </ul>
              )
            ) : (
              <p className="text-sm text-gray-500 italic">Click evaluate to see results.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

export default function FeatureFlagForm() {
  const defaultFlagData: FlagFormValues = {
    flagName: 'my-first-flag',
    disable: false,
    trackEvent: true,
    variations: [
      { id: '1', name: 'Variation_1', value: 'true' },
      { id: '2', name: 'Variation_2', value: 'false' },
    ],
    targetingRules: [],
    defaultServe: 'Variation_1',
    metadata: [],
  };

  const form = useForm<MultiFlagValues>({
    defaultValues: {
      flags: [defaultFlagData],
    },
    validatorAdapter: zodValidator,
    validators: {
      onChange: MultiFlagSchema,
    },
  });

  return (
    <div className="min-h-screen bg-[#252526] text-gray-300 p-6 flex gap-6 font-sans">
      <div className="flex-1 max-w-4xl overflow-y-auto pr-4 pb-12">
        <form onSubmit={(e) => e.preventDefault()}>
          <form.Field name="flags" mode="array">
            {(flagsField) => (
              <div>
                {flagsField.state.value.map((flag, index) => (
                  <SingleFlagEditor
                    key={index}
                    form={form}
                    flagIndex={index}
                    isMultiple={flagsField.state.value.length > 1}
                  />
                ))}

                {/* Add Another Flag */}
                <div
                  className="mt-16 pt-8 border-t border-gray-700 flex items-center gap-3 text-sm text-gray-300 hover:text-white cursor-pointer transition-colors w-max"
                  onClick={() => flagsField.pushValue({ ...defaultFlagData, flagName: `new-flag-${flagsField.state.value.length + 1}` })}
                >
                  <button type="button" className="w-6 h-6 flex items-center justify-center bg-teal-500/20 text-teal-400 rounded-full font-bold text-lg pointer-events-none">
                    +
                  </button>
                  <span>Add another flag</span>
                </div>
              </div>
            )}
          </form.Field>
        </form>
      </div>

      {/* Live Preview */}
      <div className="w-[480px] flex-shrink-0 sticky top-6 h-[calc(100vh-3rem)]">
        <form.Subscribe
          selector={(state) => state.values}
          children={(values) => <LivePreview data={values} />}
        />
      </div>
    </div>
  );
}