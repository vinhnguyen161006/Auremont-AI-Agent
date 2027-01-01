import assert from "node:assert/strict";
import { test } from "node:test";
import { plainAiText } from "../src/utils/plainAiText.ts";

const cases: [name: string, input: string, expected: string][] = [
  ["drops emoji", "Dạ, căn 2PN còn hàng ạ 🏠", "Dạ, căn 2PN còn hàng ạ"],
  ["drops joined emoji and keeps ®", "Auremont® “xin chào” 👨‍👩‍👧 bạn", 'Auremont® "xin chào" bạn'],
  ["keeps a price range a range", "🔑 Giá từ 3–5 tỷ — đã gồm VAT…", "Giá từ 3 - 5 tỷ, đã gồm VAT..."],
  ["keeps a range whose ends carry units", "28 m² – 36 m², 3 tỷ—5 tỷ", "28 m² - 36 m², 3 tỷ - 5 tỷ"],
  ["normalises list markers", "– Studio: 28–36 m²\n• 2PN", "- Studio: 28 - 36 m²\n- 2PN"],
  ["leaves plain text alone", "Căn BE1-1205, 01/02 - 03/02, 2PN+1 #12 *\n\nDòng 2", "Căn BE1-1205, 01/02 - 03/02, 2PN+1 #12 *\n\nDòng 2"],
];

for (const [name, input, expected] of cases) {
  test(name, () => assert.equal(plainAiText(input), expected));
}
