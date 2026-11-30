// shape / relation で共通の部品

/** ツール(=構造化出力)の名前 */
export const TOOL_NAME = 'report';

/** 画像と一緒に送る、ユーザー側の指示 */
export const USER_PROMPT =
  'この写真から関数で表せるものを見つけて、report で報告してください。name と desc は必ず日本語で書いてください(英語は不可)。';

/** items の各要素で共通の項目 */
const COMMON_PROPS = {
  name: { type: 'string', description: '見つけたものの短い名前(日本語)' },
  anchor: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description: '吹き出しを出す位置[x,y](0〜1)。対象の上端あたり' },
  desc: { type: 'string', description: 'なぜその関数になるのか、40字以内のやさしい日本語の解説' },
};

/** report ツールを作る。itemProps / required は用途ごとの項目 */
export const reportTool = (description, maxItems, itemProps, required) => ({
  name: TOOL_NAME,
  description,
  input_schema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        maxItems,
        items: { type: 'object', properties: { ...COMMON_PROPS, ...itemProps }, required: ['name', 'anchor', 'desc', ...required] },
      },
    },
    required: ['items'],
  },
});
