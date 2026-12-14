'use client';

import { useCallback, useEffect, useMemo, useState, type ButtonHTMLAttributes, type CSSProperties, type FormEvent, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { useRouter } from 'next/navigation';
import styles from '@/app/admin/admin.module.css';
import { DEFAULT_STORE_THEME, normalizeStoreTheme, STORE_THEME_FIELDS, type StoreThemeColors } from '@/lib/store-theme';
import { DEFAULT_INSTALLMENT_SETTINGS } from '@/lib/installment-settings';
import { DEFAULT_CUSTOMER_CONTACT_FIELDS, normalizeCustomerContactFields, type CustomerContactField } from '@/lib/customer-contact-fields';

type AdminUser = { id: string; email: string; name: string; role: 'super_admin' | 'admin'; permissions?: string[]; active?: boolean };
const DEFAULT_ADMIN_COLORS = { skyBlue: '#7DD3FC', blue: '#0284C7' };
type AnyRow = Record<string, unknown>;

const PRODUCT_COLOR_OPTIONS = [
  { name: 'أسود', hex: '#111827' }, { name: 'أبيض', hex: '#ffffff' },
  { name: 'أزرق', hex: '#2563eb' }, { name: 'أزرق سماوي', hex: '#38bdf8' },
  { name: 'أحمر', hex: '#dc2626' }, { name: 'أصفر', hex: '#facc15' },
  { name: 'أخضر', hex: '#16a34a' }, { name: 'بنفسجي', hex: '#9333ea' },
  { name: 'وردي', hex: '#ec4899' }, { name: 'ذهبي', hex: '#d4a017' },
  { name: 'فضي', hex: '#c0c0c0' }, { name: 'رمادي', hex: '#9ca3af' },
  { name: 'برتقالي', hex: '#f97316' }, { name: 'بني', hex: '#92400e' },
  { name: 'بيج', hex: '#d6c2a1' }, { name: 'تيتانيوم طبيعي', hex: '#8b8d8f' },
  { name: 'تيتانيوم أزرق', hex: '#536b83' }, { name: 'تيتانيوم أسود', hex: '#34383d' },
  { name: 'تيتانيوم أبيض', hex: '#d9d9d6' }
];

// مكتبة الألوان تحتفظ بكل الألوان الحالية وتضيف درجات وألوانًا جديدة.
const PRODUCT_COLOR_LIBRARY = [
  { name: 'كحلي', hex: '#172554' },
  { name: 'أزرق ملكي', hex: '#1d4ed8' },
  { name: 'أزرق داكن', hex: '#1e40af' },
  { name: 'تركواز', hex: '#0d9488' },
  { name: 'سماوي فاتح', hex: '#7dd3fc' },
  { name: 'أخضر زيتوني', hex: '#65743a' },
  { name: 'أخضر فاتح', hex: '#86efac' },
  { name: 'نعناعي', hex: '#a7f3d0' },
  { name: 'أخضر زمردي', hex: '#047857' },
  { name: 'نبيتي', hex: '#881337' },
  { name: 'خمري', hex: '#7f1d1d' },
  { name: 'مرجاني', hex: '#fb7185' },
  { name: 'موف', hex: '#c084fc' },
  { name: 'ليلكي', hex: '#d8b4fe' },
  { name: 'لافندر', hex: '#a78bfa' },
  { name: 'وردي فاتح', hex: '#f9a8d4' },
  { name: 'خوخي', hex: '#fdba9a' },
  { name: 'كريمي', hex: '#fff1d6' },
  { name: 'عاجي', hex: '#f5f0dc' },
  { name: 'شامبين', hex: '#e7d3a8' },
  { name: 'نحاسي', hex: '#b87333' },
  { name: 'برونزي', hex: '#cd7f32' },
  { name: 'رصاصي داكن', hex: '#4b5563' },
  { name: 'رمادي فاتح', hex: '#e5e7eb' },
  { name: 'جرافيت', hex: '#374151' },
  { name: 'تيتانيوم صحراوي', hex: '#a99b83' },
  { name: 'تيتانيوم أزرق فاتح', hex: '#829bb3' },
  { name: 'تيتانيوم بنفسجي', hex: '#77708c' },
  { name: 'أصفر خردلي', hex: '#ca8a04' },
  { name: 'ليموني', hex: '#d9f99d' },
  { name: 'درجة إضافية 1', hex: '#652929' },
  { name: 'درجة إضافية 2', hex: '#29653b' },
  { name: 'درجة إضافية 3', hex: '#4c2965' },
  { name: 'درجة إضافية 4', hex: '#655e29' },
  { name: 'درجة إضافية 5', hex: '#295b65' },
  { name: 'درجة إضافية 6', hex: '#65294a' },
  { name: 'درجة إضافية 7', hex: '#386529' },
  { name: 'درجة إضافية 8', hex: '#2c2965' },
  { name: 'درجة إضافية 9', hex: '#653d29' },
  { name: 'درجة إضافية 10', hex: '#29654f' },
  { name: 'درجة إضافية 11', hex: '#602965' },
  { name: 'درجة إضافية 12', hex: '#596529' },
  { name: 'درجة إضافية 13', hex: '#294765' },
  { name: 'درجة إضافية 14', hex: '#652936' },
  { name: 'درجة إضافية 15', hex: '#29652f' },
  { name: 'درجة إضافية 16', hex: '#402965' },
  { name: 'درجة إضافية 17', hex: '#655229' },
  { name: 'درجة إضافية 18', hex: '#296563' },
  { name: 'درجة إضافية 19', hex: '#652956' },
  { name: 'درجة إضافية 20', hex: '#456529' },
  { name: 'درجة إضافية 21', hex: '#293365' },
  { name: 'درجة إضافية 22', hex: '#653129' },
  { name: 'درجة إضافية 23', hex: '#296543' },
  { name: 'درجة إضافية 24', hex: '#542965' },
  { name: 'درجة إضافية 25', hex: '#656529' },
  { name: 'درجة إضافية 26', hex: '#295465' },
  { name: 'درجة إضافية 27', hex: '#652942' },
  { name: 'درجة إضافية 28', hex: '#316529' },
  { name: 'درجة إضافية 29', hex: '#342965' },
  { name: 'درجة إضافية 30', hex: '#654529' },
  { name: 'درجة إضافية 31', hex: '#296557' },
  { name: 'درجة إضافية 32', hex: '#652963' },
  { name: 'درجة إضافية 33', hex: '#516529' },
  { name: 'درجة إضافية 34', hex: '#294065' },
  { name: 'درجة إضافية 35', hex: '#65292e' },
  { name: 'درجة إضافية 36', hex: '#296536' },
  { name: 'درجة إضافية 37', hex: '#482965' },
  { name: 'درجة إضافية 38', hex: '#655929' },
  { name: 'درجة إضافية 39', hex: '#296065' },
  { name: 'درجة إضافية 40', hex: '#65294f' },
  { name: 'درجة إضافية 41', hex: '#3d6529' },
  { name: 'درجة إضافية 42', hex: '#292c65' },
  { name: 'درجة إضافية 43', hex: '#653929' },
  { name: 'درجة إضافية 44', hex: '#29654a' },
  { name: 'درجة إضافية 45', hex: '#5c2965' },
  { name: 'درجة إضافية 46', hex: '#5e6529' },
  { name: 'درجة إضافية 47', hex: '#294c65' },
  { name: 'درجة إضافية 48', hex: '#65293b' },
  { name: 'درجة إضافية 49', hex: '#29652a' },
  { name: 'درجة إضافية 50', hex: '#3b2965' },
  { name: 'درجة إضافية 51', hex: '#654d29' },
  { name: 'درجة إضافية 52', hex: '#29655e' },
  { name: 'درجة إضافية 53', hex: '#65295b' },
  { name: 'درجة إضافية 54', hex: '#496529' },
  { name: 'درجة إضافية 55', hex: '#293865' },
  { name: 'درجة إضافية 56', hex: '#652c29' },
  { name: 'درجة إضافية 57', hex: '#29653e' },
  { name: 'درجة إضافية 58', hex: '#4f2965' },
  { name: 'درجة إضافية 59', hex: '#656129' },
  { name: 'درجة إضافية 60', hex: '#295865' },
  { name: 'درجة إضافية 61', hex: '#652947' },
  { name: 'درجة إضافية 62', hex: '#356529' },
  { name: 'درجة إضافية 63', hex: '#2f2965' },
  { name: 'درجة إضافية 64', hex: '#654029' },
  { name: 'درجة إضافية 65', hex: '#296552' },
  { name: 'درجة إضافية 66', hex: '#632965' },
  { name: 'درجة إضافية 67', hex: '#566529' },
  { name: 'درجة إضافية 68', hex: '#294465' },
  { name: 'درجة إضافية 69', hex: '#652933' },
  { name: 'درجة إضافية 70', hex: '#296531' },
  { name: 'درجة إضافية 71', hex: '#432965' },
  { name: 'درجة إضافية 72', hex: '#655429' },
  { name: 'درجة إضافية 73', hex: '#296565' },
  { name: 'درجة إضافية 74', hex: '#652953' },
  { name: 'درجة إضافية 75', hex: '#426529' },
  { name: 'درجة إضافية 76', hex: '#293065' },
  { name: 'درجة إضافية 77', hex: '#653429' },
  { name: 'درجة إضافية 78', hex: '#296545' },
  { name: 'درجة إضافية 79', hex: '#572965' },
  { name: 'درجة إضافية 80', hex: '#626529' },
  { name: 'درجة إضافية 81', hex: '#295165' },
  { name: 'درجة إضافية 82', hex: '#65293f' },
  { name: 'درجة إضافية 83', hex: '#2e6529' },
  { name: 'درجة إضافية 84', hex: '#372965' },
  { name: 'درجة إضافية 85', hex: '#654829' },
  { name: 'درجة إضافية 86', hex: '#29655a' },
  { name: 'درجة إضافية 87', hex: '#652960' },
  { name: 'درجة إضافية 88', hex: '#4e6529' },
  { name: 'درجة إضافية 89', hex: '#293d65' },
  { name: 'درجة إضافية 90', hex: '#65292b' },
  { name: 'درجة إضافية 91', hex: '#296539' },
  { name: 'درجة إضافية 92', hex: '#4b2965' },
  { name: 'درجة إضافية 93', hex: '#655c29' },
  { name: 'درجة إضافية 94', hex: '#295d65' },
  { name: 'درجة إضافية 95', hex: '#65294c' },
  { name: 'درجة إضافية 96', hex: '#3a6529' },
  { name: 'درجة إضافية 97', hex: '#2a2965' },
  { name: 'درجة إضافية 98', hex: '#653c29' },
  { name: 'درجة إضافية 99', hex: '#29654d' },
  { name: 'درجة إضافية 100', hex: '#5f2965' },
  { name: 'درجة إضافية 101', hex: '#5b6529' },
  { name: 'درجة إضافية 102', hex: '#294965' },
  { name: 'درجة إضافية 103', hex: '#652938' },
  { name: 'درجة إضافية 104', hex: '#29652d' },
  { name: 'درجة إضافية 105', hex: '#3e2965' },
  { name: 'درجة إضافية 106', hex: '#655029' },
  { name: 'درجة إضافية 107', hex: '#296561' },
  { name: 'درجة إضافية 108', hex: '#652958' },
  { name: 'درجة إضافية 109', hex: '#476529' },
  { name: 'درجة إضافية 110', hex: '#293565' },
  { name: 'درجة إضافية 111', hex: '#652f29' },
  { name: 'درجة إضافية 112', hex: '#296541' },
  { name: 'درجة إضافية 113', hex: '#522965' },
  { name: 'درجة إضافية 114', hex: '#656429' },
  { name: 'درجة إضافية 115', hex: '#295665' },
  { name: 'درجة إضافية 116', hex: '#652944' },
  { name: 'درجة إضافية 117', hex: '#336529' },
  { name: 'درجة إضافية 118', hex: '#322965' },
  { name: 'درجة إضافية 119', hex: '#654329' },
  { name: 'درجة إضافية 120', hex: '#296555' },
  { name: 'درجة إضافية 121', hex: '#652964' },
  { name: 'درجة إضافية 122', hex: '#536529' },
  { name: 'درجة إضافية 123', hex: '#294165' },
  { name: 'درجة إضافية 124', hex: '#652930' },
  { name: 'درجة إضافية 125', hex: '#296534' },
  { name: 'درجة إضافية 126', hex: '#462965' },
  { name: 'درجة إضافية 127', hex: '#655729' },
  { name: 'درجة إضافية 128', hex: '#296265' },
  { name: 'درجة إضافية 129', hex: '#652950' },
  { name: 'درجة إضافية 130', hex: '#3f6529' },
  { name: 'درجة إضافية 131', hex: '#292d65' },
  { name: 'درجة إضافية 132', hex: '#653729' },
  { name: 'درجة إضافية 133', hex: '#296548' },
  { name: 'درجة إضافية 134', hex: '#5a2965' },
  { name: 'درجة إضافية 135', hex: '#5f6529' },
  { name: 'درجة إضافية 136', hex: '#294e65' },
  { name: 'درجة إضافية 137', hex: '#65293c' },
  { name: 'درجة إضافية 138', hex: '#2b6529' },
  { name: 'درجة إضافية 139', hex: '#392965' },
  { name: 'درجة إضافية 140', hex: '#654b29' },
  { name: 'درجة إضافية 141', hex: '#29655c' },
  { name: 'درجة إضافية 142', hex: '#65295d' },
  { name: 'درجة إضافية 143', hex: '#4b6529' },
  { name: 'درجة إضافية 144', hex: '#293a65' },
  { name: 'درجة إضافية 145', hex: '#652b29' },
  { name: 'درجة إضافية 146', hex: '#29653c' },
  { name: 'درجة إضافية 147', hex: '#4e2965' },
  { name: 'درجة إضافية 148', hex: '#655f29' },
  { name: 'درجة إضافية 149', hex: '#295a65' },
  { name: 'درجة إضافية 150', hex: '#652949' },
  { name: 'درجة إضافية 151', hex: '#376529' },
  { name: 'درجة إضافية 152', hex: '#2d2965' },
  { name: 'درجة إضافية 153', hex: '#653f29' },
  { name: 'درجة إضافية 154', hex: '#296550' },
  { name: 'درجة إضافية 155', hex: '#622965' },
  { name: 'درجة إضافية 156', hex: '#586529' },
  { name: 'درجة إضافية 157', hex: '#294665' },
  { name: 'درجة إضافية 158', hex: '#652935' },
  { name: 'درجة إضافية 159', hex: '#296530' },
  { name: 'درجة إضافية 160', hex: '#412965' },
  { name: 'درجة إضافية 161', hex: '#655329' },
  { name: 'درجة إضافية 162', hex: '#296564' },
  { name: 'درجة إضافية 163', hex: '#652955' },
  { name: 'درجة إضافية 164', hex: '#446529' },
  { name: 'درجة إضافية 165', hex: '#293265' },
  { name: 'درجة إضافية 166', hex: '#653229' },
  { name: 'درجة إضافية 167', hex: '#296544' },
  { name: 'درجة إضافية 168', hex: '#552965' },
  { name: 'درجة إضافية 169', hex: '#646529' },
  { name: 'درجة إضافية 170', hex: '#295365' },
  { name: 'درجة إضافية 171', hex: '#652941' },
  { name: 'درجة إضافية 172', hex: '#306529' },
  { name: 'درجة إضافية 173', hex: '#352965' },
  { name: 'درجة إضافية 174', hex: '#654629' },
  { name: 'درجة إضافية 175', hex: '#296558' },
  { name: 'درجة إضافية 176', hex: '#652962' },
  { name: 'درجة إضافية 177', hex: '#506529' },
  { name: 'درجة إضافية 178', hex: '#293f65' },
  { name: 'درجة إضافية 179', hex: '#65292d' },
  { name: 'درجة إضافية 180', hex: '#296537' },
  { name: 'درجة إضافية 181', hex: '#492965' },
  { name: 'درجة إضافية 182', hex: '#655a29' },
  { name: 'درجة إضافية 183', hex: '#295f65' },
  { name: 'درجة إضافية 184', hex: '#65294d' },
  { name: 'درجة إضافية 185', hex: '#3c6529' },
  { name: 'درجة إضافية 186', hex: '#292a65' },
  { name: 'درجة إضافية 187', hex: '#653a29' },
  { name: 'درجة إضافية 188', hex: '#29654b' },
  { name: 'درجة إضافية 189', hex: '#5d2965' },
  { name: 'درجة إضافية 190', hex: '#5c6529' },
  { name: 'درجة إضافية 191', hex: '#294b65' },
  { name: 'درجة إضافية 192', hex: '#652939' },
  { name: 'درجة إضافية 193', hex: '#29652b' },
  { name: 'درجة إضافية 194', hex: '#3c2965' },
  { name: 'درجة إضافية 195', hex: '#654e29' },
  { name: 'درجة إضافية 196', hex: '#29655f' },
  { name: 'درجة إضافية 197', hex: '#65295a' },
  { name: 'درجة إضافية 198', hex: '#486529' },
  { name: 'درجة إضافية 199', hex: '#293765' },
  { name: 'درجة إضافية 200', hex: '#652d29' },
  { name: 'درجة إضافية 201', hex: '#29653f' },
  { name: 'درجة إضافية 202', hex: '#502965' },
  { name: 'درجة إضافية 203', hex: '#656229' },
  { name: 'درجة إضافية 204', hex: '#295765' },
  { name: 'درجة إضافية 205', hex: '#652946' },
  { name: 'درجة إضافية 206', hex: '#346529' },
  { name: 'درجة إضافية 207', hex: '#302965' },
  { name: 'درجة إضافية 208', hex: '#654229' },
  { name: 'درجة إضافية 209', hex: '#296553' },
  { name: 'درجة إضافية 210', hex: '#652965' },
  { name: 'درجة إضافية 211', hex: '#556529' },
  { name: 'درجة إضافية 212', hex: '#294365' },
  { name: 'درجة إضافية 213', hex: '#652932' },
  { name: 'درجة إضافية 214', hex: '#296533' },
  { name: 'درجة إضافية 215', hex: '#442965' },
  { name: 'درجة إضافية 216', hex: '#655629' },
  { name: 'درجة إضافية 217', hex: '#296465' },
  { name: 'درجة إضافية 218', hex: '#652952' },
  { name: 'درجة إضافية 219', hex: '#416529' },
  { name: 'درجة إضافية 220', hex: '#292f65' },
  { name: 'درجة إضافية 221', hex: '#653529' },
  { name: 'درجة إضافية 222', hex: '#296547' },
  { name: 'درجة إضافية 223', hex: '#582965' },
  { name: 'درجة إضافية 224', hex: '#616529' },
  { name: 'درجة إضافية 225', hex: '#295065' },
  { name: 'درجة إضافية 226', hex: '#65293e' },
  { name: 'درجة إضافية 227', hex: '#2d6529' },
  { name: 'درجة إضافية 228', hex: '#382965' },
  { name: 'درجة إضافية 229', hex: '#654929' },
  { name: 'درجة إضافية 230', hex: '#29655b' },
  { name: 'درجة إضافية 231', hex: '#65295f' },
  { name: 'درجة إضافية 232', hex: '#4d6529' },
  { name: 'درجة إضافية 233', hex: '#293c65' },
  { name: 'درجة إضافية 234', hex: '#65292a' },
  { name: 'درجة إضافية 235', hex: '#29653a' },
  { name: 'درجة إضافية 236', hex: '#655d29' },
  { name: 'درجة إضافية 237', hex: '#295c65' },
  { name: 'درجة إضافية 238', hex: '#65294b' },
  { name: 'درجة إضافية 239', hex: '#396529' },
  { name: 'درجة إضافية 240', hex: '#2b2965' },
  { name: 'درجة إضافية 241', hex: '#29654e' },
  { name: 'درجة إضافية 242', hex: '#294865' },
  { name: 'درجة إضافية 243', hex: '#29652e' },
  { name: 'درجة إضافية 244', hex: '#3f2965' },
  { name: 'درجة إضافية 245', hex: '#655129' },
  { name: 'درجة إضافية 246', hex: '#296562' },
  { name: 'درجة إضافية 247', hex: '#652957' },
  { name: 'درجة إضافية 248', hex: '#293465' },
  { name: 'درجة إضافية 249', hex: '#653029' },
  { name: 'درجة إضافية 250', hex: '#296542' },
  { name: 'درجة إضافية 251', hex: '#532965' },
  { name: 'درجة إضافية 252', hex: '#652943' },
  { name: 'درجة إضافية 253', hex: '#332965' },
  { name: 'درجة إضافية 254', hex: '#654429' },
  { name: 'درجة إضافية 255', hex: '#296556' },
  { name: 'درجة إضافية 256', hex: '#526529' },
  { name: 'درجة إضافية 257', hex: '#65292f' },
  { name: 'درجة إضافية 258', hex: '#296535' },
  { name: 'درجة إضافية 259', hex: '#472965' },
  { name: 'درجة إضافية 260', hex: '#655829' },
  { name: 'درجة إضافية 261', hex: '#296165' },
  { name: 'درجة إضافية 262', hex: '#3e6529' },
  { name: 'درجة إضافية 263', hex: '#653829' },
  { name: 'درجة إضافية 264', hex: '#5b2965' },
  { name: 'درجة إضافية 265', hex: '#294d65' },
  { name: 'درجة إضافية 266', hex: '#2a6529' },
  { name: 'درجة إضافية 267', hex: '#654c29' },
  { name: 'درجة إضافية 268', hex: '#65295c' },
  { name: 'درجة إضافية 269', hex: '#4a6529' },
  { name: 'درجة إضافية 270', hex: '#293965' },
  { name: 'درجة إضافية 271', hex: '#29653d' },
  { name: 'درجة إضافية 272', hex: '#656029' },
  { name: 'درجة إضافية 273', hex: '#295965' },
  { name: 'درجة إضافية 274', hex: '#652948' },
  { name: 'درجة إضافية 275', hex: '#366529' },
  { name: 'درجة إضافية 276', hex: '#2e2965' },
  { name: 'درجة إضافية 277', hex: '#296551' },
  { name: 'درجة إضافية 278', hex: '#576529' },
  { name: 'درجة إضافية 279', hex: '#294565' },
  { name: 'درجة إضافية 280', hex: '#652934' },
  { name: 'درجة إضافية 281', hex: '#422965' },
  { name: 'درجة إضافية 282', hex: '#652954' },
  { name: 'درجة إضافية 283', hex: '#436529' },
  { name: 'درجة إضافية 284', hex: '#293165' },
  { name: 'درجة إضافية 285', hex: '#653329' },
  { name: 'درجة إضافية 286', hex: '#562965' },
  { name: 'درجة إضافية 287', hex: '#636529' },
  { name: 'درجة إضافية 288', hex: '#652940' },
  { name: 'درجة إضافية 289', hex: '#362965' },
  { name: 'درجة إضافية 290', hex: '#654729' },
  { name: 'درجة إضافية 291', hex: '#296559' },
  { name: 'درجة إضافية 292', hex: '#4f6529' },
  { name: 'درجة إضافية 293', hex: '#65292c' },
  { name: 'درجة إضافية 294', hex: '#296538' },
  { name: 'درجة إضافية 295', hex: '#4a2965' },
  { name: 'درجة إضافية 296', hex: '#655b29' },
  { name: 'درجة إضافية 297', hex: '#295e65' },
  { name: 'درجة إضافية 298', hex: '#3b6529' },
  { name: 'درجة إضافية 299', hex: '#292965' },
  { name: 'درجة إضافية 300', hex: '#653b29' },
  { name: 'درجة إضافية 301', hex: '#29654c' },
  { name: 'درجة إضافية 302', hex: '#5e2965' },
  { name: 'درجة إضافية 303', hex: '#294a65' },
  { name: 'درجة إضافية 304', hex: '#29652c' },
  { name: 'درجة إضافية 305', hex: '#654f29' },
  { name: 'درجة إضافية 306', hex: '#652959' },
  { name: 'درجة إضافية 307', hex: '#293665' },
  { name: 'درجة إضافية 308', hex: '#296540' },
  { name: 'درجة إضافية 309', hex: '#656329' },
  { name: 'درجة إضافية 310', hex: '#652945' },
  { name: 'درجة إضافية 311', hex: '#312965' },
  { name: 'درجة إضافية 312', hex: '#296554' },
  { name: 'درجة إضافية 313', hex: '#546529' },
  { name: 'درجة إضافية 314', hex: '#294265' },
  { name: 'درجة إضافية 315', hex: '#652931' },
  { name: 'درجة إضافية 316', hex: '#452965' },
  { name: 'درجة إضافية 317', hex: '#1e6d71' },
  { name: 'درجة إضافية 318', hex: '#711e55' },
  { name: 'درجة إضافية 319', hex: '#3d711e' },
  { name: 'درجة إضافية 320', hex: '#1e2471' },
  { name: 'درجة إضافية 321', hex: '#71301e' },
  { name: 'درجة إضافية 322', hex: '#1e7148' },
  { name: 'درجة إضافية 323', hex: '#601e71' },
  { name: 'درجة إضافية 324', hex: '#69711e' },
  { name: 'درجة إضافية 325', hex: '#1e5171' },
  { name: 'درجة إضافية 326', hex: '#711e39' },
  { name: 'درجة إضافية 327', hex: '#21711e' },
  { name: 'درجة إضافية 328', hex: '#331e71' },
  { name: 'درجة إضافية 329', hex: '#714b1e' },
  { name: 'درجة إضافية 330', hex: '#1e7164' },
  { name: 'درجة إضافية 331', hex: '#711e66' },
  { name: 'درجة إضافية 332', hex: '#4e711e' },
  { name: 'درجة إضافية 333', hex: '#1e3671' },
  { name: 'درجة إضافية 334', hex: '#711f1e' },
  { name: 'درجة إضافية 335', hex: '#1e7137' },
  { name: 'درجة إضافية 336', hex: '#4f1e71' },
  { name: 'درجة إضافية 337', hex: '#71671e' },
  { name: 'درجة إضافية 338', hex: '#1e6271' },
  { name: 'درجة إضافية 339', hex: '#711e4a' },
  { name: 'درجة إضافية 340', hex: '#32711e' },
  { name: 'درجة إضافية 341', hex: '#221e71' },
  { name: 'درجة إضافية 342', hex: '#713a1e' },
  { name: 'درجة إضافية 343', hex: '#1e7152' },
  { name: 'درجة إضافية 344', hex: '#6b1e71' },
  { name: 'درجة إضافية 345', hex: '#5f711e' },
  { name: 'درجة إضافية 346', hex: '#1e4771' },
  { name: 'درجة إضافية 347', hex: '#711e2f' },
  { name: 'درجة إضافية 348', hex: '#1e7126' },
  { name: 'درجة إضافية 349', hex: '#3e1e71' },
  { name: 'درجة إضافية 350', hex: '#71561e' },
  { name: 'درجة إضافية 351', hex: '#1e716e' },
  { name: 'درجة إضافية 352', hex: '#711e5b' },
  { name: 'درجة إضافية 353', hex: '#43711e' },
  { name: 'درجة إضافية 354', hex: '#1e2b71' },
  { name: 'درجة إضافية 355', hex: '#71291e' },
  { name: 'درجة إضافية 356', hex: '#1e7141' },
  { name: 'درجة إضافية 357', hex: '#591e71' },
  { name: 'درجة إضافية 358', hex: '#70711e' },
  { name: 'درجة إضافية 359', hex: '#1e5871' },
  { name: 'درجة إضافية 360', hex: '#711e40' },
  { name: 'درجة إضافية 361', hex: '#27711e' },
  { name: 'درجة إضافية 362', hex: '#2d1e71' },
  { name: 'درجة إضافية 363', hex: '#71451e' },
  { name: 'درجة إضافية 364', hex: '#1e715d' },
  { name: 'درجة إضافية 365', hex: '#711e6c' },
  { name: 'درجة إضافية 366', hex: '#54711e' },
  { name: 'درجة إضافية 367', hex: '#1e3c71' },
  { name: 'درجة إضافية 368', hex: '#711e24' },
  { name: 'درجة إضافية 369', hex: '#1e7130' },
  { name: 'درجة إضافية 370', hex: '#481e71' },
  { name: 'درجة إضافية 371', hex: '#71611e' },
  { name: 'درجة إضافية 372', hex: '#1e6971' },
  { name: 'درجة إضافية 373', hex: '#711e51' },
  { name: 'درجة إضافية 374', hex: '#39711e' },
  { name: 'درجة إضافية 375', hex: '#1e2071' },
  { name: 'درجة إضافية 376', hex: '#71341e' },
  { name: 'درجة إضافية 377', hex: '#1e714c' },
  { name: 'درجة إضافية 378', hex: '#641e71' },
  { name: 'درجة إضافية 379', hex: '#65711e' },
  { name: 'درجة إضافية 380', hex: '#1e4d71' },
  { name: 'درجة إضافية 381', hex: '#711e35' },
  { name: 'درجة إضافية 382', hex: '#1e711f' },
  { name: 'درجة إضافية 383', hex: '#371e71' },
  { name: 'درجة إضافية 384', hex: '#714f1e' },
  { name: 'درجة إضافية 385', hex: '#1e7168' },
  { name: 'درجة إضافية 386', hex: '#711e62' },
  { name: 'درجة إضافية 387', hex: '#4a711e' },
  { name: 'درجة إضافية 388', hex: '#1e3271' },
  { name: 'درجة إضافية 389', hex: '#71231e' },
  { name: 'درجة إضافية 390', hex: '#1e713b' },
  { name: 'درجة إضافية 391', hex: '#531e71' },
  { name: 'درجة إضافية 392', hex: '#716b1e' },
  { name: 'درجة إضافية 393', hex: '#1e5e71' },
  { name: 'درجة إضافية 394', hex: '#711e46' },
  { name: 'درجة إضافية 395', hex: '#2e711e' },
  { name: 'درجة إضافية 396', hex: '#261e71' },
  { name: 'درجة إضافية 397', hex: '#713e1e' },
  { name: 'درجة إضافية 398', hex: '#1e7156' },
  { name: 'درجة إضافية 399', hex: '#6f1e71' },
  { name: 'درجة إضافية 400', hex: '#5b711e' },
  { name: 'درجة إضافية 401', hex: '#1e4371' },
  { name: 'درجة إضافية 402', hex: '#711e2a' },
  { name: 'درجة إضافية 403', hex: '#1e712a' },
  { name: 'درجة إضافية 404', hex: '#421e71' },
  { name: 'درجة إضافية 405', hex: '#715a1e' },
  { name: 'درجة إضافية 406', hex: '#1e6f71' },
  { name: 'درجة إضافية 407', hex: '#711e57' },
  { name: 'درجة إضافية 408', hex: '#3f711e' },
  { name: 'درجة إضافية 409', hex: '#1e2771' },
  { name: 'درجة إضافية 410', hex: '#712d1e' },
  { name: 'درجة إضافية 411', hex: '#1e7145' },
  { name: 'درجة إضافية 412', hex: '#5e1e71' },
  { name: 'درجة إضافية 413', hex: '#6c711e' },
  { name: 'درجة إضافية 414', hex: '#1e5471' },
  { name: 'درجة إضافية 415', hex: '#711e3c' },
  { name: 'درجة إضافية 416', hex: '#23711e' },
  { name: 'درجة إضافية 417', hex: '#311e71' },
  { name: 'درجة إضافية 418', hex: '#71491e' },
  { name: 'درجة إضافية 419', hex: '#1e7161' },
  { name: 'درجة إضافية 420', hex: '#711e68' },
  { name: 'درجة إضافية 421', hex: '#50711e' },
  { name: 'درجة إضافية 422', hex: '#1e3871' },
  { name: 'درجة إضافية 423', hex: '#711e20' },
  { name: 'درجة إضافية 424', hex: '#1e7134' },
  { name: 'درجة إضافية 425', hex: '#4c1e71' },
  { name: 'درجة إضافية 426', hex: '#71651e' },
  { name: 'درجة إضافية 427', hex: '#1e6571' },
  { name: 'درجة إضافية 428', hex: '#711e4d' },
  { name: 'درجة إضافية 429', hex: '#35711e' },
  { name: 'درجة إضافية 430', hex: '#201e71' },
  { name: 'درجة إضافية 431', hex: '#71381e' },
  { name: 'درجة إضافية 432', hex: '#1e7150' },
  { name: 'درجة إضافية 433', hex: '#681e71' },
  { name: 'درجة إضافية 434', hex: '#61711e' },
  { name: 'درجة إضافية 435', hex: '#1e4971' },
  { name: 'درجة إضافية 436', hex: '#711e31' },
  { name: 'درجة إضافية 437', hex: '#1e7123' },
  { name: 'درجة إضافية 438', hex: '#3b1e71' },
  { name: 'درجة إضافية 439', hex: '#71531e' },
  { name: 'درجة إضافية 440', hex: '#1e716c' },
  { name: 'درجة إضافية 441', hex: '#711e5e' },
  { name: 'درجة إضافية 442', hex: '#46711e' },
  { name: 'درجة إضافية 443', hex: '#1e2d71' },
  { name: 'درجة إضافية 444', hex: '#71271e' },
  { name: 'درجة إضافية 445', hex: '#1e713f' },
  { name: 'درجة إضافية 446', hex: '#571e71' },
  { name: 'درجة إضافية 447', hex: '#716f1e' },
  { name: 'درجة إضافية 448', hex: '#1e5a71' },
  { name: 'درجة إضافية 449', hex: '#711e42' },
  { name: 'درجة إضافية 450', hex: '#2a711e' },
  { name: 'درجة إضافية 451', hex: '#2a1e71' },
  { name: 'درجة إضافية 452', hex: '#71421e' },
  { name: 'درجة إضافية 453', hex: '#1e715b' },
  { name: 'درجة إضافية 454', hex: '#711e6f' },
  { name: 'درجة إضافية 455', hex: '#57711e' },
  { name: 'درجة إضافية 456', hex: '#1e3f71' },
  { name: 'درجة إضافية 457', hex: '#711e26' },
  { name: 'درجة إضافية 458', hex: '#1e712e' },
  { name: 'درجة إضافية 459', hex: '#461e71' },
  { name: 'درجة إضافية 460', hex: '#715e1e' },
  { name: 'درجة إضافية 461', hex: '#1e6b71' },
  { name: 'درجة إضافية 462', hex: '#711e53' },
  { name: 'درجة إضافية 463', hex: '#3b711e' },
  { name: 'درجة إضافية 464', hex: '#1e2371' },
  { name: 'درجة إضافية 465', hex: '#71311e' },
  { name: 'درجة إضافية 466', hex: '#1e7149' },
  { name: 'درجة إضافية 467', hex: '#621e71' },
  { name: 'درجة إضافية 468', hex: '#68711e' },
  { name: 'درجة إضافية 469', hex: '#1e5071' },
  { name: 'درجة إضافية 470', hex: '#711e38' }
];

type ProductRow = AnyRow & {
  id: string; name: string; category: string; categoryId: string; price: number;
  oldPrice?: number; details: string; shortDescription?: string; colors?: string[]; colorImages?: Record<string, string>;
  storageOptions?: string[]; storagePrices?: Record<string, number>; specifications?: string[];
  images?: string[]; sourceProductUrl?: string; sourceBrand?: string; sourceSku?: string;
};
type CategoryRow = AnyRow & { id: string; name: string; description?: string; productCount?: number; displayOrder?: number };
type OrderRow = AnyRow & {
  id: string; orderNumber?: string; status: string; total: number;
  subtotal?: number; discountAmount?: number; discountCode?: string; discountPercent?: number;
  installment?: boolean; installmentDownPayment?: number; installmentMonths?: number;
  paymentMethod?: 'mada' | 'visa' | string; paymentStatus?: string;
  customer?: { name?: string; phone?: string; email?: string; address?: string; contactFields?: Array<{ id?: string; label?: string; value?: string }> };
  items?: Array<{ name?: string; quantity?: number; color?: string; storage?: string }>;
  customerNotificationKey?: string; cancellationReason?: string;
};
type ReviewRow = AnyRow & { id: string; name?: string; comment?: string; rating?: number; visible?: boolean; createdAt?: string; orderNumber?: string };
type BannerRow = { id: string; imageUrl: string; alt: string };
type CategoryBannerRow = { id: string; categoryId: string; categoryName: string; imageUrl: string; alt: string; size: 'medium' | 'large' | 'largest' };
type DiscountRow = AnyRow & { id: string; code: string; discountType?: 'percentage' | 'fixed'; discountPercent?: number; discountValue?: number; startAt?: string; endAt?: string; scope: 'all' | 'products'; productIds?: string[]; active: boolean; createdAt?: string };
type InstallmentSettingsRow = { enabled: boolean; months: number[]; downPayments: number[]; maxCartProducts: number | null };
type StorePage = { key: string; title: string; group: string; content: string };
type TelegramAdminSettings = {
  botTokenConfigured: boolean;
  webhookSecretConfigured: boolean;
  adminIds: string[];
  webhookUrl: string;
  botId: number | null;
  botUsername: string;
  webhookStatus: string;
  pendingUpdateCount: number | null;
  lastWebhookError: string;
  lastWebhookCheck: string | null;
};
type StoreData = {
  settings: Record<string, AnyRow>;
  pages: StorePage[];
  banners: BannerRow[];
  categories: Array<{ id: string; name: string }>;
  categoryBanners: CategoryBannerRow[];
};
type ViewKey = 'dashboard' | 'products' | 'categories' | 'orders' | 'installments' | 'discounts'
  | 'store-data' | 'store-contact' | 'store-colors' | 'store-pages' | 'store-page-editor' | 'store-banners' | 'store-category-banners'
  | 'reviews' | 'admins' | 'security' | 'store-telegram';

const NAV: Array<{ id: ViewKey; label: string; icon: string }> = [
  { id: 'dashboard', label: 'الرئيسية', icon: '⌂' },
  { id: 'products', label: 'المنتجات', icon: '▦' },
  { id: 'categories', label: 'الأقسام', icon: '▤' },
  { id: 'orders', label: 'طلبات العملاء', icon: '▣' },
  { id: 'installments', label: 'التقسيط والسلة', icon: '◷' },
  { id: 'discounts', label: 'الخصومات', icon: '%' }
];

const SETTINGS_NAV: Array<{ id: ViewKey; label: string; icon: string }> = [
  { id: 'store-data', label: 'بيانات المتجر والفوتر', icon: '▤' },
  { id: 'store-contact', label: 'بيانات تواصل العميل', icon: '▤' },
  { id: 'store-colors', label: 'ألوان المتجر', icon: '◈' },
  { id: 'store-telegram', label: 'إعدادات بوت تيليجرام', icon: '✈' },
  { id: 'store-pages', label: 'السياسات وخدمة العملاء', icon: '▧' },
  { id: 'store-banners', label: 'السلايدر والعروض', icon: '▧' },
  { id: 'store-category-banners', label: 'سلايدر الأقسام', icon: '▧' },
  { id: 'reviews', label: 'تقييمات العملاء', icon: '☆' },
  { id: 'admins', label: 'المديرون', icon: '♙' },
  { id: 'security', label: 'كلمة المرور والأمان', icon: '⌑' }
];

const ADMIN_PERMISSION_OPTIONS: Array<{ id: ViewKey; label: string }> = [
  { id: 'dashboard', label: 'الرئيسية' }, { id: 'products', label: 'المنتجات' },
  { id: 'categories', label: 'الأقسام' }, { id: 'orders', label: 'طلبات العملاء' },
  { id: 'installments', label: 'التقسيط والسلة' }, { id: 'discounts', label: 'الخصومات' },
  { id: 'store-data', label: 'بيانات المتجر والفوتر' }, { id: 'store-contact', label: 'بيانات تواصل العميل' }, { id: 'store-colors', label: 'ألوان المتجر' },
  { id: 'store-pages', label: 'السياسات وخدمة العملاء' }, { id: 'store-page-editor', label: 'تعديل صفحات المتجر' },
  { id: 'store-banners', label: 'السلايدر والعروض' }, { id: 'store-category-banners', label: 'سلايدر الأقسام' },
  { id: 'reviews', label: 'تقييمات العملاء' }, { id: 'admins', label: 'المديرون' },
  { id: 'security', label: 'كلمة المرور والأمان' }, { id: 'store-telegram', label: 'إعدادات بوت تيليجرام' }
];

const PAGE_OPTIONS = [
  ['privacy', 'سياسة الخصوصية'], ['terms', 'الشروط والأحكام'], ['returns', 'الاستبدال والاسترجاع'],
  ['warranty', 'سياسة الضمان'], ['shipping', 'الشحن والتوصيل'], ['payment-methods', 'طرق الدفع'],
  ['ordering', 'طلب الدفع والشراء'], ['faq', 'الأسئلة الشائعة']
] as const;

const ORDER_STATUS_LABELS: Record<string, string> = {
  new: 'جديد', confirmed: 'تم التأكيد', preparing: 'قيد التجهيز', shipped: 'تم الشحن',
  completed: 'مكتمل', cancelled: 'ملغي'
};

function cn(...parts: Array<string | false | undefined>) {
  return parts.filter(Boolean).join(' ');
}

function money(value: unknown) {
  const amount = Number(value || 0);
  return (Number.isFinite(amount) ? amount : 0).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ر.س';
}

function formatDate(value: unknown) {
  if (!value) return '—';
  const date = new Date(String(value));
  return Number.isFinite(date.getTime()) ? date.toLocaleString('ar-SA', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
}

function lines(value: unknown) {
  return Array.isArray(value) ? value.map(String).join('\n') : '';
}

function parseLines(value: string) {
  return [...new Set(value.split(/[\r\n,،;؛]+/).map((item) => item.trim()).filter(Boolean))];
}

function parseStoragePrices(value: string) {
  const result: Record<string, number> = {};
  // كل سطر مساحة وسعر؛ الفاصلة داخل السعر للفصل بين الآلاف وليست فاصلًا بين الخيارات.
  for (const entry of value.split(/[\r\n;؛]+/)) {
    const match = entry.trim().match(/^(.+?)\s*=\s*([\d٠-٩][\d٠-٩,٬\s]*(?:\.\d+)?)$/);
    if (!match) continue;
    const normalizedPrice = match[2]
      .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .replace(/[٬,\s]/g, '');
    const price = Number(normalizedPrice);
    if (Number.isFinite(price) && price > 0) result[match[1].trim()] = price;
  }
  return result;
}


function productStoragePriceLines(product: ProductRow | null) {
  if (!product) return '';
  const prices = product.storagePrices || {};
  const options = [...new Set([...(product.storageOptions || []), ...Object.keys(prices)])];
  return options.length
    ? options.map((storage) => storage + '=' + (prices[storage] ?? product.price)).join('\n')
    : String(product.price);
}


async function uploadAdminMedia(files: File[]) {
  if (!files.length) return [] as Array<{ id: string; ref: string }>;
  const form = new FormData();
  for (const file of files) form.append('files', file);
  const response = await fetch('/api/admin/media', { method: 'POST', credentials: 'same-origin', body: form });
  const data = await response.json() as { files?: Array<{ id: string; ref: string }>; error?: string };
  if (!response.ok) throw new Error(data.error || 'تعذر رفع الصور.');
  return data.files || [];
}

function parsePairLines(value: string) {
  const result: Record<string, string> = {};
  for (const entry of value.split(/[\r\n]+/)) {
    const separator = entry.indexOf('=');
    if (separator < 1) continue;
    const key = entry.slice(0, separator).trim();
    const item = entry.slice(separator + 1).trim();
    if (key && item) result[key] = item;
  }
  return result;
}

async function apiGet<T>(view: string, params?: Record<string, string>): Promise<T> {
  const search = new URLSearchParams({ view, ...(params || {}) });
  const response = await fetch('/api/admin?' + search.toString(), {
    cache: 'no-store', credentials: 'same-origin'
  });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error || 'تعذر تحميل البيانات.');
  return data;
}

async function apiPost<T>(payload: Record<string, unknown>): Promise<T> {
  const response = await fetch('/api/admin', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error || 'تعذر تنفيذ العملية.');
  return data;
}

function Field({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={cn(styles['admin-form-field'], wide && styles.wide)}><span>{label}</span>{children}</label>;
}

function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(styles['admin-input'], props.className)} />;
}

function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn(styles['admin-textarea'], props.className)} />;
}

function Button({
  children, kind = 'primary', ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'secondary' | 'danger' | 'quiet' }) {
  const className = kind === 'primary' ? styles['admin-primary-button']
    : kind === 'secondary' ? styles['admin-secondary-button']
      : kind === 'danger' ? styles['admin-danger-button'] : styles['admin-quiet-button'];
  return <button {...props} className={cn(className, props.className)}>{children}</button>;
}

function Panel({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode }) {
  return <section className={styles['admin-panel']}>
    <header className={styles['admin-panel-header']}>
      <div><h2>{title}</h2>{subtitle ? <p>{subtitle}</p> : null}</div>
      {action}
    </header>
    {children}
  </section>;
}

export default function AdminDashboard({ initialAdmin, initialAdminColors = DEFAULT_ADMIN_COLORS }: { initialAdmin: AdminUser; initialAdminColors?: { skyBlue: string; blue: string } }) {
  const router = useRouter();
  const [view, setView] = useState<ViewKey>(() => initialAdmin.role === 'super_admin' || initialAdmin.permissions?.includes('dashboard') ? 'dashboard' : (ADMIN_PERMISSION_OPTIONS.find((item) => initialAdmin.permissions?.includes(item.id))?.id || 'dashboard'));
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [stats, setStats] = useState<Record<string, number>>({});
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [categoryPositionDrafts, setCategoryPositionDrafts] = useState<Record<string, string>>({});
  const [expandedProductCategories, setExpandedProductCategories] = useState<string[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [discounts, setDiscounts] = useState<DiscountRow[]>([]);
  const [discountScope, setDiscountScope] = useState<'all' | 'products'>('all');
  const [discountType, setDiscountType] = useState<'percentage' | 'fixed'>('percentage');
  const [store, setStore] = useState<StoreData>({ settings: {}, pages: [], banners: [], categories: [], categoryBanners: [] });
  const [themeColors, setThemeColors] = useState<StoreThemeColors>(DEFAULT_STORE_THEME);
  const [adminColors, setAdminColors] = useState(initialAdminColors);
  const [customerContactFields, setCustomerContactFields] = useState<CustomerContactField[]>(DEFAULT_CUSTOMER_CONTACT_FIELDS);
  const [telegramSettings, setTelegramSettings] = useState<TelegramAdminSettings>({
    botTokenConfigured: false, webhookSecretConfigured: false, adminIds: [], webhookUrl: '',
    botId: null, botUsername: '', webhookStatus: 'unknown', pendingUpdateCount: null,
    lastWebhookError: '', lastWebhookCheck: null
  });
  const [telegramForm, setTelegramForm] = useState({
    botToken: '', webhookUrl: '', webhookSecret: ''
  });
  const [telegramConnectionOk, setTelegramConnectionOk] = useState<boolean | null>(null);
  const [telegramAdminLink, setTelegramAdminLink] = useState('');
  const [installmentSettings, setInstallmentSettings] = useState<InstallmentSettingsRow>({ ...DEFAULT_INSTALLMENT_SETTINGS, months: [...DEFAULT_INSTALLMENT_SETTINGS.months], downPayments: [...DEFAULT_INSTALLMENT_SETTINGS.downPayments] });
  const [newInstallmentMonths, setNewInstallmentMonths] = useState('');
  const [newInstallmentDownPayment, setNewInstallmentDownPayment] = useState('');
  const [query, setQuery] = useState('');
  const [productEditor, setProductEditor] = useState<ProductRow | null | false>(false);
  const [selectedProductImages, setSelectedProductImages] = useState<Array<{ file: File; color: string }>>([]);
  const [productColorPickerIndex, setProductColorPickerIndex] = useState<number | null>(null);
  const [categoryEditor, setCategoryEditor] = useState<CategoryRow | null | false>(false);
  const [caseMaskLinks, setCaseMaskLinks] = useState<Record<string, string>>({});
  const [selectedPage, setSelectedPage] = useState<string>('privacy');
  const [pageContent, setPageContent] = useState('');
  const [adminForm, setAdminForm] = useState<{ name: string; email: string; password: string; permissions: string[] }>({ name: '', email: '', password: '', permissions: [] });
  const [permissionPickerOpen, setPermissionPickerOpen] = useState(false);
  const [securityForm, setSecurityForm] = useState({ currentPassword: '', newPassword: '' });
  const [adminEmail, setAdminEmail] = useState(initialAdmin.email);
  const [emailDraft, setEmailDraft] = useState(initialAdmin.email);
  const [pendingEmail, setPendingEmail] = useState('');
  const [emailCurrentPassword, setEmailCurrentPassword] = useState('');
  const [emailConfirmError, setEmailConfirmError] = useState('');
  const [emailConfirmOpen, setEmailConfirmOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [adminLogoText, setAdminLogoText] = useState('أرض الجوال');

  const isSuperAdmin = initialAdmin.role === 'super_admin';
  const canAccessView = (target: ViewKey) => isSuperAdmin || Boolean(initialAdmin.permissions?.includes(target));
  const activeNav = NAV.find((item) => item.id === view) || SETTINGS_NAV.find((item) => item.id === view);
  const selectedPageTitle = PAGE_OPTIONS.find(([key]) => key === selectedPage)?.[1] || 'صفحة المتجر';
  const currentPage = useMemo(
    () => store.pages.find((page) => page.key === selectedPage),
    [store.pages, selectedPage]
  );

  const loadView = useCallback(async (target: ViewKey = view) => {
    setLoading(true);
    setError('');
    try {
      if (target === 'dashboard') {
        const data = await apiGet<{ stats: Record<string, number> }>('dashboard');
        setStats(data.stats || {});
      } else if (target === 'products') {
        const suffix = query.trim() ? '&q=' + encodeURIComponent(query.trim()) : '';
        const [data, categoryData] = await Promise.all([
          apiGet<{ products: ProductRow[] }>('products', query.trim() ? { q: query.trim() } : undefined),
          apiGet<{ categories: CategoryRow[] }>('categories', { accessFor: 'products' })
        ]);
        setProducts(data.products || []);
        setCategories(categoryData.categories || []);
        setCategoryPositionDrafts({});
      } else if (target === 'categories') {
        const data = await apiGet<{ categories: CategoryRow[] }>('categories');
        setCategories(data.categories || []);
        setCategoryPositionDrafts({});
      } else if (target === 'orders') {
        const data = await apiGet<{ orders: OrderRow[] }>('orders');
        setOrders(data.orders || []);
      } else if (target === 'installments') {
        const data = await apiGet<{ settings: InstallmentSettingsRow }>('installments');
        setInstallmentSettings(data.settings);
      } else if (target === 'discounts') {
        const [discountData, productData] = await Promise.all([
          apiGet<{ discounts: DiscountRow[] }>('discounts'),
          apiGet<{ products: ProductRow[] }>('products', { accessFor: 'discounts' })
        ]);
        setDiscounts(discountData.discounts || []);
        setProducts(productData.products || []);
      } else if (target === 'store-telegram') {
        const data = await apiGet<{ telegram: TelegramAdminSettings }>('store-telegram');
        const telegram = data.telegram;
        setTelegramSettings(telegram);
        setTelegramForm({
          botToken: '',
          webhookUrl: telegram.webhookUrl || '',
          webhookSecret: ''
        });
      } else if (target === 'store-data' || target === 'store-contact' || target === 'store-pages' || target === 'store-page-editor' || target === 'store-banners' || target === 'store-category-banners' || target === 'store-colors') {
        const data = await apiGet<StoreData>('store', { section: target });
        setStore({ settings: data.settings || {}, pages: data.pages || [], banners: data.banners || [], categories: data.categories || [], categoryBanners: data.categoryBanners || [] });
        setThemeColors(normalizeStoreTheme(data.settings?.theme?.colors));
        const savedAdminColors = data.settings?.['admin-theme']?.colors as Record<string, unknown> | undefined;
        if (savedAdminColors) {
          setAdminColors((current) => ({
            skyBlue: typeof savedAdminColors.skyBlue === 'string' && /^#[0-9a-f]{6}$/i.test(savedAdminColors.skyBlue) ? savedAdminColors.skyBlue.toUpperCase() : current.skyBlue,
            blue: typeof savedAdminColors.blue === 'string' && /^#[0-9a-f]{6}$/i.test(savedAdminColors.blue) ? savedAdminColors.blue.toUpperCase() : current.blue
          }));
        }
        setCustomerContactFields(normalizeCustomerContactFields(data.settings?.['customer-contact']?.fields));
      } else if (target === 'reviews') {
        const data = await apiGet<{ reviews: ReviewRow[] }>('reviews');
        setReviews(data.reviews || []);
      } else if (target === 'admins') {
        const data = await apiGet<{ admins: AdminUser[] }>('admins');
        setAdmins(data.admins || []);
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'حدث خطأ أثناء تحميل الصفحة.';
      if (message.includes('جلسة الإدارة')) {
        router.replace('/admin/login');
        return;
      }
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [view, query, isSuperAdmin, router]);

  useEffect(() => { void loadView(view); }, [view, loadView]);

  useEffect(() => {
    let active = true;
    const refreshLogoText = async () => {
      try {
        const response = await fetch('/api/store-settings', { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json() as { logoText?: string };
        if (active && typeof data.logoText === 'string' && data.logoText.trim()) {
          setAdminLogoText(data.logoText.trim());
        }
      } catch {
        // Keep the default brand label if the settings endpoint is unavailable.
      }
    };
    void refreshLogoText();
    window.addEventListener('focus', refreshLogoText);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshLogoText);
    };
  }, []);

  useEffect(() => {
    if (currentPage) setPageContent(currentPage.content || '');
    else setPageContent('');
  }, [currentPage]);

  useEffect(() => { setSelectedProductImages([]); }, [productEditor]);

  async function runAction(payload: Record<string, unknown>, refreshView: ViewKey = view) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiPost<{ message?: string }>(payload);
      setNotice(result.message || 'تم تنفيذ العملية بنجاح.');
      setProductEditor(false);
      setCategoryEditor(false);
      await loadView(refreshView);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذر تنفيذ العملية.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveCategoryPosition(categoryId: string, currentIndex: number) {
    const rawPosition = categoryPositionDrafts[categoryId] ?? String(currentIndex + 1);
    const normalizedPosition = rawPosition.trim()
      .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
    const targetPosition = Number(normalizedPosition);

    if (!Number.isInteger(targetPosition) || targetPosition < 1 || targetPosition > categories.length) {
      setError('رقم الترتيب يجب أن يكون من 1 إلى ' + categories.length + '.');
      return;
    }

    const ids = categories.map((item) => item.id);
    const currentPosition = ids.indexOf(categoryId);
    if (currentPosition < 0) {
      setError('القسم غير موجود في القائمة الحالية. حدّث الصفحة وحاول مرة أخرى.');
      return;
    }

    const [movedCategoryId] = ids.splice(currentPosition, 1);
    ids.splice(targetPosition - 1, 0, movedCategoryId);

    if (ids.every((id, index) => id === categories[index].id)) {
      setNotice('القسم بالفعل في الترتيب رقم ' + targetPosition + '.');
      setCategoryPositionDrafts((current) => ({ ...current, [categoryId]: String(targetPosition) }));
      return;
    }

    const saved = await runAction({ action: 'reorder-categories', ids }, 'categories');
    if (saved) setCategoryPositionDrafts({});
  }

  async function logout() {
    try { await fetch('/api/admin/auth', { method: 'DELETE', credentials: 'same-origin' }); } catch { /* Cookie is cleared by the endpoint. */ }
    router.replace('/admin/login');
    router.refresh();
  }

  function changeView(target: ViewKey) {
    setError('');
    setNotice('');
    if (!canAccessView(target)) { setError('ليس لديك صلاحية الدخول إلى هذه الصفحة.'); return; }
    if (SETTINGS_NAV.some((item) => item.id === target)) setSettingsOpen(true);
    setView(target);
    setQuery('');
    if (typeof window !== 'undefined' && window.innerWidth < 760) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  async function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const form = new FormData(event.currentTarget);
    const editingProduct = productEditor && typeof productEditor === 'object' ? productEditor : null;
    const categoryId = String(form.get('categoryId') || '');
    const rawStoragePrices = String(form.get('storagePrices') || '').trim();
    const storagePrices = parseStoragePrices(rawStoragePrices);
    const storageOptions = Object.keys(storagePrices);
    const simplePrice = Number(rawStoragePrices);
    const price = Number(Object.values(storagePrices)[0] ?? (Number.isFinite(simplePrice) && simplePrice > 0 ? simplePrice : editingProduct?.price ?? 0));
    const existingImages = editingProduct?.images || parseLines(String(form.get('images') || ''));
    try {
      let images = existingImages;
      const colorImages: Record<string, string> = { ...(editingProduct?.colorImages || {}) };
      if (selectedProductImages.length) {
        if (selectedProductImages.some((item) => !item.color)) {
          setError('اختر لونًا لكل صورة قبل الحفظ.');
          return;
        }
        const uploaded = await uploadAdminMedia(selectedProductImages.map((item) => item.file));
        images = [...images, ...uploaded.map((item) => item.ref)];
        selectedProductImages.forEach((item, index) => {
          if (uploaded[index]) colorImages[item.color] = uploaded[index].ref;
        });
      }
      if (images.length > 10) {
        setError('الحد الأقصى 10 صور للمنتج. احذف بعض الصور قبل إضافة صور أخرى.');
        return;
      }
      const colors = [...new Set([...(editingProduct?.colors || []), ...Object.keys(colorImages)])];
      const payload: Record<string, unknown> = {
        action: 'save-product',
        ...(editingProduct ? { id: editingProduct.id } : {}),
        name: form.get('name'),
        categoryId,
        price,
        ...(editingProduct && Number(editingProduct.oldPrice) > price ? { oldPrice: editingProduct.oldPrice } : {}),
        details: form.get('details'),
        colors,
        storageOptions,
        storagePrices,
        specifications: parseLines(String(form.get('specifications') || '')),
        colorImages,
        images
      };
      await runAction(payload, 'products');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذر رفع الصور أو حفظ المنتج.');
    }
  }

  async function submitCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await runAction({
      action: 'save-category',
      ...(categoryEditor ? { id: categoryEditor.id } : {}),
      name: form.get('name'),
      description: form.get('description')
    }, 'categories');
  }

  async function changeOrder(order: OrderRow, status: string) {
    const reason = status === 'cancelled' ? window.prompt('سبب الإلغاء (اختياري):') || '' : '';
    await runAction({ action: 'update-order', id: order.id, status, reason }, 'orders');
  }

  async function submitDiscount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const productIds = form.getAll('productIds').map((value) => String(value)).filter(Boolean);
    const created = await runAction({
      action: 'create-discount',
      discountType,
      ...(discountType === 'fixed' ? { discountValue: Number(form.get('discountValue')) } : { discountPercent: Number(form.get('discountPercent')) }),
      startAt: form.get('startAt') ? new Date(String(form.get('startAt'))).toISOString() : '',
      endAt: form.get('endAt') ? new Date(String(form.get('endAt'))).toISOString() : '',
      scope: discountScope,
      productIds
    }, 'discounts');
    if (created) {
      formElement.reset();
      setDiscountScope('all');
      setDiscountType('percentage');
    }
  }

  async function saveStoreSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError(''); setNotice('');
    try {
      const logoFiles = form.getAll('logoFile').filter((file): file is File => file instanceof File && file.size > 0);
      const iconOneFiles = form.getAll('iconOneFile').filter((file): file is File => file instanceof File && file.size > 0);
      const iconTwoFiles = form.getAll('iconTwoFile').filter((file): file is File => file instanceof File && file.size > 0);
      const [uploadedLogo, uploadedIconOne, uploadedIconTwo] = await Promise.all([
        logoFiles.length ? uploadAdminMedia(logoFiles.slice(0, 1)) : Promise.resolve([]),
        iconOneFiles.length ? uploadAdminMedia(iconOneFiles.slice(0, 1)) : Promise.resolve([]),
        iconTwoFiles.length ? uploadAdminMedia(iconTwoFiles.slice(0, 1)) : Promise.resolve([])
      ]);
      const payload: Record<string, unknown> = {
        action: 'save-store-settings',
        projectName: form.get('projectName'),
        logoText: form.get('logoText'),
        whatsappNumber: form.get('whatsappNumber'),
        vatNumber: form.get('vatNumber'),
        logoBackgroundMode: form.get('removeLogoBackground') === 'on' ? 'without' : 'with',
        iconOneLinkUrl: form.get('iconOneLinkUrl'),
        iconTwoLinkUrl: form.get('iconTwoLinkUrl'),
        ...(uploadedLogo.length ? { logoMediaId: uploadedLogo[0].id } : {}),
        ...(uploadedIconOne.length ? { iconOneMediaId: uploadedIconOne[0].id } : {}),
        ...(uploadedIconTwo.length ? { iconTwoMediaId: uploadedIconTwo[0].id } : {}),
        ...(form.get('removeLogo') === 'on' && !uploadedLogo.length ? { removeLogo: true } : {})
      };
      const result = await apiPost<{ message?: string }>(payload);
      setNotice(result.message || 'تم حفظ الإعدادات.');
      const savedLogoText = String(form.get('logoText') || '').trim();
      if (savedLogoText) setAdminLogoText(savedLogoText);
      await loadView('store-data');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذر حفظ إعدادات المتجر.');
    } finally { setBusy(false); }
  }

  async function saveStoreTheme() {
    const saved = await runAction({ action: 'save-store-theme', theme: themeColors }, 'store-colors');
    if (saved && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('store-theme:updated'));
    }
  }

  async function resetStoreColors() {
    if (!window.confirm('استعادة ألوان المتجر والإدارة إلى الألوان الافتراضية الحالية؟')) return;
    const saved = await runAction({ action: 'reset-store-colors' }, 'store-colors');
    if (saved) {
      setThemeColors(DEFAULT_STORE_THEME);
      setAdminColors(DEFAULT_ADMIN_COLORS);
      window.dispatchEvent(new Event('store-theme:updated'));
    }
  }

  async function resetStoreBanners() {
    if (!window.confirm('حذف جميع صور سلايدر العروض وإرجاع الصفحة فارغة؟')) return;
    await runAction({ action: 'reset-store-banners' }, 'store-banners');
  }

  async function resetCategoryBanners() {
    if (!window.confirm('حذف جميع صور سلايدر الأقسام وإرجاع الصفحة فارغة؟')) return;
    await runAction({ action: 'reset-category-banners' }, 'store-category-banners');
  }

  async function resetInstallmentSettings() {
    if (!window.confirm('استعادة إعدادات التقسيط الافتراضية الحالية؟')) return;
    const saved = await runAction({ action: 'reset-installment-settings' }, 'installments');
    if (saved) {
      setInstallmentSettings({
        ...DEFAULT_INSTALLMENT_SETTINGS,
        months: [...DEFAULT_INSTALLMENT_SETTINGS.months],
        downPayments: [...DEFAULT_INSTALLMENT_SETTINGS.downPayments],
        maxCartProducts: DEFAULT_INSTALLMENT_SETTINGS.maxCartProducts
      });
      setNewInstallmentMonths('');
      setNewInstallmentDownPayment('');
    }
  }

  async function saveAdminColors() { await runAction({ action: 'save-admin-colors', colors: adminColors }, 'store-colors'); }

  function toggleCustomerContactRequired(field: CustomerContactField) { setCustomerContactFields((current) => current.map((item) => item.id === field.id ? { ...item, required: !item.required } : item)); }

  function editCustomerContactField(field: CustomerContactField) {
    const entered = window.prompt('تعديل اسم الخانة:', field.label);
    if (entered === null) return;
    const label = entered.trim();
    if (!label) { setError('اكتب اسمًا للخانة.'); return; }
    setError('');
    setCustomerContactFields((current) => current.map((item) => item.id === field.id ? { ...item, label: label.slice(0, 80) } : item));
  }

  function deleteCustomerContactField(field: CustomerContactField) {
    if (!window.confirm('حذف خانة «' + field.label + '»؟')) return;
    setError('');
    setCustomerContactFields((current) => current.filter((item) => item.id !== field.id));
  }

  function addCustomerContactField() {
    const entered = window.prompt('اكتب اسم الخانة الجديدة:');
    if (entered === null) return;
    const label = entered.trim();
    if (!label) { setError('اكتب اسمًا للخانة الجديدة.'); return; }
    if (customerContactFields.length >= 20) { setError('يمكن إضافة 20 خانة كحد أقصى.'); return; }
    const id = 'custom-' + window.crypto.randomUUID();
    setError('');
    setCustomerContactFields((current) => [...current, { id, label: label.slice(0, 80), required: false }]);
  }

  async function saveCustomerContactFields() {
    await runAction({ action: 'save-customer-contact-fields', fields: customerContactFields }, 'store-contact');
  }

  async function saveTelegramSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    setTelegramConnectionOk(null);
    try {
      await apiPost({
        action: 'save-telegram-settings',
        botToken: telegramForm.botToken,
        webhookUrl: telegramForm.webhookUrl
      });
      setTelegramForm((current) => ({ ...current, botToken: '', webhookSecret: '' }));
      setTelegramAdminLink('');
      try {
        await apiPost({ action: 'test-telegram-connection' });
        await apiPost({ action: 'update-telegram-webhook' });
        setTelegramConnectionOk(true);
      } catch {
        setTelegramConnectionOk(false);
      }
      await loadView('store-telegram');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذر حفظ إعدادات البوت.');
    } finally {
      setBusy(false);
    }
  }

  async function createTelegramAdminLink() {
    setBusy(true);
    setError('');
    setNotice('');
    setTelegramAdminLink('');
    try {
      const result = await apiPost<{ message?: string; url?: string }>({ action: 'create-telegram-admin-link' });
      if (!result.url) throw new Error('لم يتم إنشاء رابط الربط.');
      setTelegramAdminLink(result.url);
      setNotice(result.message || 'تم إنشاء رابط ربط المشرف.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذر إنشاء رابط ربط المشرف.');
    } finally {
      setBusy(false);
    }
  }

  async function runTelegramAction(action: 'test-telegram-connection' | 'update-telegram-webhook' | 'refresh-telegram-status') {
    await runAction({ action }, 'store-telegram');
  }

  function normalizeAdminNumber(value: string) {
    return Number(value.trim()
      .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
      .replace(/[٬,\s]/g, ''));
  }

  function editInstallmentMonth(month: number) {
    const entered = window.prompt('عدّل مدة التقسيط بالشهور:', String(month));
    if (entered === null) return;
    const value = normalizeAdminNumber(entered);
    if (!Number.isInteger(value) || value < 1 || value > 120) {
      setError('أدخل عدد شهور صحيحًا من 1 إلى 120.');
      return;
    }
    if (value !== month && installmentSettings.months.includes(value)) {
      setError('مدة التقسيط موجودة بالفعل.');
      return;
    }
    setError('');
    setInstallmentSettings((current) => ({
      ...current,
      months: current.months.map((item) => item === month ? value : item).sort((a, b) => a - b)
    }));
  }

  function editInstallmentDownPayment(amount: number) {
    const entered = window.prompt('عدّل مبلغ الدفعة المقدمة:', String(amount));
    if (entered === null) return;
    const value = normalizeAdminNumber(entered);
    if (!Number.isInteger(value) || value < 1 || value > 100000000) {
      setError('أدخل مبلغ دفعة مقدمة صحيحًا.');
      return;
    }
    if (value !== amount && installmentSettings.downPayments.includes(value)) {
      setError('مبلغ الدفعة المقدمة موجود بالفعل.');
      return;
    }
    setError('');
    setInstallmentSettings((current) => ({
      ...current,
      downPayments: current.downPayments.map((item) => item === amount ? value : item).sort((a, b) => a - b)
    }));
  }

  function addInstallmentMonth() {
    const value = normalizeAdminNumber(newInstallmentMonths);
    if (!Number.isInteger(value) || value < 1 || value > 120) {
      setError('أدخل عدد شهور صحيحًا من 1 إلى 120.');
      return;
    }
    if (installmentSettings.months.includes(value)) {
      setError('مدة التقسيط موجودة بالفعل.');
      return;
    }
    setError('');
    setInstallmentSettings((current) => ({ ...current, months: [...current.months, value].sort((a, b) => a - b) }));
    setNewInstallmentMonths('');
  }

  function addInstallmentDownPayment() {
    const value = normalizeAdminNumber(newInstallmentDownPayment);
    if (!Number.isInteger(value) || value < 1 || value > 100000000) {
      setError('أدخل مبلغ دفعة مقدمة صحيحًا.');
      return;
    }
    if (installmentSettings.downPayments.includes(value)) {
      setError('مبلغ الدفعة المقدمة موجود بالفعل.');
      return;
    }
    setError('');
    setInstallmentSettings((current) => ({ ...current, downPayments: [...current.downPayments, value].sort((a, b) => a - b) }));
    setNewInstallmentDownPayment('');
  }

  async function saveInstallmentSettings() {
    await runAction({
      action: 'save-installment-settings',
      enabled: installmentSettings.enabled,
      months: installmentSettings.months,
      downPayments: installmentSettings.downPayments,
      maxCartProducts: installmentSettings.maxCartProducts
    }, 'installments');
  }

  async function savePage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction({ action: 'save-store-page', key: selectedPage, content: pageContent }, 'store-page-editor');
  }

  async function addBanner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const selected = form.get('bannerFile');
    if (!(selected instanceof File) || selected.size === 0) {
      setError('اختر صورة لإضافتها إلى سلايدر العروض.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const uploaded = await uploadAdminMedia([selected]);
      const result = await apiPost<{ message?: string }>({ action: 'add-banner-media', mediaId: uploaded[0]?.id, alt: 'عرض' });
      setNotice(result.message || 'تمت إضافة صورة العرض.');
      formElement.reset();
      await loadView('store-banners');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذرت إضافة صورة العرض.');
    } finally { setBusy(false); }
  }

  async function addCategoryBanner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const categoryId = String(form.get('categoryId') || '');
    const selected = form.get('categoryBannerFile');
    if (!categoryId) {
      setError('اختر القسم الذي ستظهر الصورة بعده.');
      return;
    }
    if (!(selected instanceof File) || selected.size === 0) {
      setError('اختر صورة لإضافتها إلى سلايدر الأقسام.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const uploaded = await uploadAdminMedia([selected]);
      const result = await apiPost<{ message?: string }>({
        action: 'add-category-banner-media',
        categoryId,
        mediaId: uploaded[0]?.id,
        size: form.get('size'),
        alt: store.categories.find((category) => category.id === categoryId)?.name || 'قسم'
      });
      setNotice(result.message || 'تمت إضافة صورة القسم.');
      formElement.reset();
      await loadView('store-category-banners');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذرت إضافة صورة القسم.');
    } finally { setBusy(false); }
  }

  async function submitAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!adminForm.permissions.length) { setError('اختر صفحة واحدة على الأقل ضمن صلاحيات الأدمن.'); return; }
    const okay = await runAction({ action: 'create-admin', ...adminForm }, 'admins');
    if (okay) { setAdminForm({ name: '', email: '', password: '', permissions: [] }); setPermissionPickerOpen(false); }
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const okay = await runAction({ action: 'change-my-password', ...securityForm }, 'security');
    if (okay) setSecurityForm({ currentPassword: '', newPassword: '' });
  }

  function requestEmailChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextEmail = emailDraft.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail) || nextEmail.length > 190) {
      setError('أدخل بريدًا إلكترونيًا صحيحًا.');
      return;
    }
    if (nextEmail === adminEmail.trim().toLowerCase()) {
      setNotice('هذا هو البريد الإلكتروني الحالي بالفعل.');
      setError('');
      return;
    }
    setError('');
    setNotice('');
    setPendingEmail(nextEmail);
    setEmailCurrentPassword('');
    setEmailConfirmError('');
    setEmailConfirmOpen(true);
  }

  async function confirmEmailChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    setEmailConfirmError('');
    try {
      const result = await apiPost<{ message?: string }>({
        action: 'change-my-email',
        newEmail: pendingEmail,
        currentPassword: emailCurrentPassword
      });
      setAdminEmail(pendingEmail);
      setEmailDraft(pendingEmail);
      setEmailConfirmOpen(false);
      setPendingEmail('');
      setEmailCurrentPassword('');
      setEmailConfirmError('');
      setNotice(result.message || 'تم تغيير البريد الإلكتروني بنجاح.');
    } catch (reason) {
      setEmailConfirmError(reason instanceof Error ? reason.message : 'تعذر تغيير البريد الإلكتروني.');
      setEmailCurrentPassword('');
    } finally {
      setBusy(false);
    }
  }

  async function createCaseMaskLink(product: ProductRow) {
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await apiPost<{ url: string; message?: string }>({ action: 'create-case-mask-session', id: product.id });
      setCaseMaskLinks((current) => ({ ...current, [product.id]: result.url }));
      setNotice(result.message || 'تم إنشاء رابط التحديد.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذر إنشاء رابط تحديد الكفر.');
    } finally { setBusy(false); }
  }

  const filteredProducts = products;
  const productGroups = useMemo(() => {
    const assignedProductIds = new Set<string>();
    const activeCategoryIds = new Set(categories.map((category) => category.id));
    const normalizeCategoryName = (value: string) => value.trim().normalize('NFKC').replace(/\s+/g, ' ').toLocaleLowerCase('ar');
    const groups = categories.map((category) => {
      const categoryProducts = filteredProducts.filter((product) => {
        if (assignedProductIds.has(product.id)) return false;
        const productCategoryId = String(product.categoryId || '');
        const belongsById = productCategoryId === category.id;
        const belongsByName = (!productCategoryId || !activeCategoryIds.has(productCategoryId))
          && normalizeCategoryName(String(product.category || '')) === normalizeCategoryName(category.name);
        if (belongsById || belongsByName) {
          assignedProductIds.add(product.id);
          return true;
        }
        return false;
      });
      return { category, products: categoryProducts };
    }).filter((group) => group.products.length > 0 || !query.trim());

    const uncategorized = filteredProducts.filter((product) => !assignedProductIds.has(product.id));
    if (uncategorized.length) {
      groups.push({
        category: { id: '__uncategorized__', name: 'منتجات بدون قسم مطابق', productCount: uncategorized.length },
        products: uncategorized
      });
    }
    return groups;
  }, [categories, filteredProducts, query]);
  return (
    <div className={styles['admin-layout']} style={{
      '--admin-sky-blue': adminColors.skyBlue,
      '--admin-blue': adminColors.blue,
      '--store-accent-start': adminColors.skyBlue,
      '--store-accent-middle': adminColors.skyBlue,
      '--store-accent-end': adminColors.blue,
      '--store-accent-border': adminColors.blue,
      '--store-accent-text': adminColors.blue
    } as unknown as CSSProperties}>
      <aside className={styles['admin-sidebar']}>
        <div className={styles['admin-sidebar-brand']}>
          <div className={styles['admin-brand-mark']}>أ</div>
          <div><strong>{adminLogoText}</strong><small>لوحة الإدارة المركزية</small></div>
        </div>
        <div>
          <div className={styles['admin-nav-label']}>إدارة المتجر</div>
          <nav className={styles['admin-nav']}>
            {NAV.filter((item) => canAccessView(item.id)).map((item) => (
              <button key={item.id} type="button" onClick={() => changeView(item.id)}
                className={cn(styles['admin-nav-button'], view === item.id && styles['is-active'])}>
                <span>{item.icon}</span><span>{item.label}</span>
              </button>
            ))}
          </nav>
          <div className={styles['admin-nav-settings']}>
            <button type="button"
              className={cn(styles['admin-nav-settings-toggle'], SETTINGS_NAV.some((item) => item.id === view) && styles['is-active'])}
              aria-expanded={settingsOpen}
              onClick={() => setSettingsOpen((open) => !open)}>
              <span>⚙</span><span>إعدادات المتجر</span><span className={styles['admin-nav-settings-chevron']}>{settingsOpen ? '−' : '+'}</span>
            </button>
            {settingsOpen ? (
              <nav className={styles['admin-subnav']}>
                {SETTINGS_NAV.filter((item) => canAccessView(item.id)).map((item) => {
                  return <button key={item.id} type="button" onClick={() => changeView(item.id)}
                    className={cn(styles['admin-nav-sub-button'], view === item.id && styles['is-active'])}>
                    <span>{item.icon}</span><span>{item.label}</span>
                  </button>;
                })}
              </nav>
            ) : null}
          </div>
        </div>
        <div className={styles['admin-sidebar-bottom']}>
          <a href="/" target="_blank" rel="noreferrer">↗ فتح المتجر</a>
          <button type="button" onClick={logout}>⤴ تسجيل الخروج</button>
        </div>
      </aside>

      <main className={styles['admin-main']}>
        <header className={styles['admin-topbar']}>
          <div>
            <h1>{activeNav?.label || 'لوحة الإدارة'}</h1>
            <p>إدارة موحدة — التغييرات محفوظة مباشرة في قاعدة بيانات المتجر</p>
          </div>
          <div className={styles['admin-user-chip']}>
            <span className={styles['admin-user-avatar']}>{initialAdmin.name.slice(0, 1) || 'م'}</span>
            <span><strong>{initialAdmin.name}</strong><small>{adminEmail}</small></span>
          </div>
        </header>

        <div className={styles['admin-content']}>
          {notice ? <div className={styles['admin-flash']} role="status">{notice}</div> : null}
          {error ? <div className={styles['admin-error']} role="alert">{error}</div> : null}
          {loading ? <div className={styles['admin-loading']}>جارٍ تحميل بيانات الإدارة...</div> : null}

          {!loading && view === 'dashboard' ? (
            <>
              <div className={styles['admin-grid']}>
                {[
                  ['المنتجات النشطة', stats.products ?? 0, '▦'],
                  ['الأقسام', stats.categories ?? 0, '▤'],
                  ['إجمالي الطلبات', stats.orders ?? 0, '▣'],
                  ['طلبات تحتاج متابعة', stats.activeOrders ?? 0, '◷'],
                  ['طلبات تم شحنها', stats.shippedOrders ?? 0, '⇢'],
                  ['صور السلايدر', stats.banners ?? 0, '▧'],
                  ['تقييمات العملاء', stats.reviews ?? 0, '☆'],
                  ['إيراد الطلبات المكتملة', money(stats.completedRevenue ?? 0), 'ر.س']
                ].map(([label, value, icon]) => (
                  <div className={cn(styles['admin-stat-card'], label === 'إجمالي الطلبات' && styles['admin-orders-stat-card'])} key={String(label)}>
                    <div><span>{label}</span><strong>{value}</strong></div>
                    <span className={styles['admin-stat-icon']}>{icon}</span>
                  </div>
                ))}
              </div>
              <Panel title="وصول سريع" subtitle="كل إجراء من هذه الشاشة يستخدم نفس قاعدة البيانات التي يتصل بها بوت الإدارة.">
                <div className={styles['admin-actions']}>
                  <Button onClick={() => { setProductEditor(null); changeView('products'); }}>＋ إضافة منتج</Button>
                  <Button kind="secondary" onClick={() => { setCategoryEditor(null); changeView('categories'); }}>＋ إضافة قسم</Button>
                  <Button kind="secondary" onClick={() => changeView('orders')}>متابعة الطلبات</Button>
                  <Button kind="secondary" onClick={() => changeView('store-data')}>إعدادات المتجر</Button>
                </div>
              </Panel>
              <Panel title="حالة الإدارة" subtitle="البيانات تُقرأ من MongoDB مباشرة دون قائمة منتجات محلية بديلة.">
                <div className={styles['admin-section-list']}>
                  <div className={styles['admin-section-row']}><strong>حساب الدخول</strong><span className={styles['admin-pill success']}>نشط</span></div>
                  <div className={styles['admin-section-row']}><strong>قاعدة البيانات</strong><span className={styles['admin-pill']}>ee_store</span></div>
                  <div className={styles['admin-section-row']}><strong>الإدارة المشتركة مع البوت</strong><span className={styles['admin-pill success']}>مفعّلة</span></div>
                </div>
              </Panel>
            </>
          ) : null}

          {!loading && view === 'products' ? (
            <>
              <Panel title="كتالوج المنتجات" subtitle="إضافة وتعديل وحذف المنتجات التي تظهر في المتجر." action={<Button onClick={() => setProductEditor(null)}>＋ منتج جديد</Button>}>
                <div className={styles['admin-toolbar']}>
                  <Input placeholder="ابحث باسم المنتج أو القسم أو SKU..." value={query} onChange={(event) => setQuery(event.target.value)} />
                  <Button kind="secondary" onClick={() => void loadView('products')}>بحث وتحديث</Button>
                </div>
                <div className={styles['admin-product-groups']}>
                  {productGroups.map(({ category, products: categoryProducts }, index) => {
                    const expanded = expandedProductCategories.includes(category.id);
                    return (
                      <section className={styles['admin-product-group']} key={category.id}>
                        <button
                          type="button"
                          className={styles['admin-product-group-toggle']}
                          aria-expanded={expanded}
                          onClick={() => setExpandedProductCategories((current) => (
                            current.includes(category.id)
                              ? current.filter((id) => id !== category.id)
                              : [...current, category.id]
                          ))}
                        >
                          <span className={styles['admin-product-group-chevron']} aria-hidden="true">{expanded ? '−' : '+'}</span>
                          <span className={styles['admin-product-group-title']}>
                            <strong>{index + 1}. {category.name}</strong>
                            <small>{categoryProducts.length.toLocaleString('ar-SA')} منتج</small>
                          </span>
                          <span className={styles['admin-pill']}>{expanded ? 'إخفاء المنتجات' : 'عرض المنتجات'}</span>
                        </button>
                        {expanded ? (
                          categoryProducts.length ? (
                            <div className={styles['admin-table-wrap']}>
                              <table className={styles['admin-table']}>
                                <thead><tr><th>المنتج</th><th>الإجراءات</th><th>القسم</th><th>السعر</th><th>التخزين</th><th>المصدر</th></tr></thead>
                                <tbody>
                                  {categoryProducts.map((product) => (
                                    <tr key={product.id}>
                                      <td><div className={styles['admin-product-cell']}>
                                        <img className={styles['admin-product-thumb']} src={product.images?.[0] ? (/^https?:\/\//.test(product.images[0]) ? product.images[0] : '/api/products/' + product.id + '/image?index=0') : '/product-image-placeholder.svg'} alt="" onError={(event) => { event.currentTarget.src = '/product-image-placeholder.svg'; }} />
                                        <span><strong>{product.name}</strong><br/><small className={styles['admin-muted']}>{product.sourceSku || product.id.slice(-7)}</small></span>
                                      </div></td>
                                      <td><div className={styles['admin-row-buttons']}>
                                        <Button kind="primary" onClick={() => setProductEditor(product)}>✎ تعديل المنتج</Button>
                                        {/جراب|كفر|phone\s*case|case\s*cover|\bcase\b/i.test(product.name + ' ' + product.category + ' ' + product.details) ? <Button kind="quiet" onClick={() => void createCaseMaskLink(product)} disabled={busy}>تحديد الكفر</Button> : null}
                                        {caseMaskLinks[product.id] ? <a className={styles['admin-secondary-button']} href={caseMaskLinks[product.id]} target="_blank" rel="noreferrer">فتح أداة التحديد ↗</a> : null}
                                        <Button kind="danger" onClick={() => { if (window.confirm('حذف المنتج «' + product.name + '»؟')) void runAction({ action: 'delete-product', id: product.id }, 'products'); }}>حذف</Button>
                                      </div></td>
                                      <td>{product.category}</td>
                                      <td><strong>{money(product.price)}</strong></td>
                                      <td>{product.storageOptions?.join('، ') || '—'}</td>
                                      <td>{product.sourceProductUrl ? <span className={styles['admin-pill']}>مستورد</span> : <span className={styles['admin-pill']}>يدوي</span>}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ) : <div className={styles['admin-empty']}>لا توجد منتجات في هذا القسم حاليًا.</div>
                        ) : null}
                      </section>
                    );
                  })}
                  {!productGroups.length ? <div className={styles['admin-empty']}>{query.trim() ? 'لا توجد نتائج مطابقة للبحث.' : 'لا توجد منتجات مسجلة في قاعدة البيانات حتى الآن.'}</div> : null}
                </div>
              </Panel>
              {productEditor !== false ? (
                <div className={styles['admin-modal-backdrop']} onMouseDown={(event) => { if (event.target === event.currentTarget) setProductEditor(false); }}>
                  <section className={cn(styles['admin-modal'], styles['admin-product-modal'])}>
                    <div className={styles['admin-panel-header']}><div><h2>{productEditor ? 'تعديل المنتج' : 'إضافة منتج جديد'}</h2><p>حفظ مباشر في كتالوج المتجر.</p></div><Button kind="quiet" onClick={() => setProductEditor(false)}>إغلاق ✕</Button></div>
                    <form onSubmit={submitProduct} className={styles['admin-product-editor-grid']}>
                      <Field label="اسم المنتج"><Input name="name" required minLength={2} maxLength={120} defaultValue={productEditor?.name || ''}/></Field>
                      <Field label="القسم"><select name="categoryId" required className={styles['admin-select']} defaultValue={productEditor?.categoryId || categories[0]?.id || ''}><option value="" disabled>اختر القسم</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></Field>
                      <Field label="المساحات والأسعار"><Textarea name="storagePrices" rows={5} required defaultValue={productStoragePriceLines(productEditor)} placeholder={'256 جيجا=5499\n512 جيجا=6299\n1 تيرا=7299'}/></Field>
                      <p style={{gridColumn:'1 / -1',margin:'-8px 0 4px',fontSize:13,lineHeight:1.8,color:'#475569'}}>كل سطر يمثل مساحة وسعرها بهذا الشكل: <strong>المساحة=السعر</strong>. البيانات الحالية تظهر تلقائيًا عند التعديل. غيّر الرقم لتعديل السعر، وغيّر اسم المساحة لتعديلها، وأضف سطرًا لإضافة مساحة جديدة، واحذف السطر لإزالة المساحة. مثال: 512 جيجا=6299</p>
                      <Field label="المواصفات (كل مواصفة في سطر)"><Textarea name="specifications" rows={4} defaultValue={lines(productEditor?.specifications)}/></Field>
                      <Field label="الوصف والتفاصيل"><Textarea name="details" rows={6} required minLength={2} maxLength={3000} defaultValue={productEditor?.details || ''}/></Field>
                      <Field label="رفع صور من جهازك (حتى 10 صور، 4 ميجابايت إجمالي الرفع)" wide>
                        <Input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" multiple onChange={(event) => {
                          const files = Array.from(event.target.files || []);
                          setSelectedProductImages((current) => [...current, ...files.map((file) => ({ file, color: '' }))]);
                          event.target.value = '';
                        }}/>
                        {selectedProductImages.length ? <div style={{display:'grid',gap:10,marginTop:12}}>
                          {selectedProductImages.map((item,index) => <div key={index} style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(150px,220px) auto',gap:10,alignItems:'center',padding:10,border:'1px solid #dbeafe',borderRadius:10}}>
                            <span style={{overflowWrap:'anywhere'}}>{item.file.name}</span>
                            <div style={{ position: 'relative', minWidth: 0 }}>
                              <select className={styles['admin-select']} required value={item.color} onChange={(event) => {
                                if (event.target.value === '__other__') { setProductColorPickerIndex(index); return; }
                                setSelectedProductImages((current) => current.map((entry,i) => i === index ? {...entry,color:event.target.value} : entry));
                              }}>
                                <option value="">اختر لون الصورة</option>
                                {PRODUCT_COLOR_OPTIONS.map((color) => <option key={color.name} value={color.name}>{color.name}</option>)}
                                <option value="__other__">لون آخر...</option>
                              </select>
                              {productColorPickerIndex === index ? (
                                <div style={{ position: 'absolute', zIndex: 30, top: 'calc(100% + 6px)', insetInlineEnd: 0, width: 'min(320px, 85vw)', padding: 12, background: '#fff', border: '1px solid #bae6fd', borderRadius: 12, boxShadow: '0 12px 30px rgba(15,23,42,.18)' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                                    <strong style={{ color: '#075985', fontSize: 12 }}>مكتبة الألوان</strong>
                                    <button type="button" onClick={() => setProductColorPickerIndex(null)} style={{ border: 0, background: 'transparent', color: '#64748b', cursor: 'pointer', fontSize: 18 }}>×</button>
                                  </div>
                                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,minmax(0,1fr))', gap: 8 }}>
                                    {PRODUCT_COLOR_LIBRARY.map((color) => (
                                      <button key={color.name} type="button" title={color.name} onClick={() => {
                                        setSelectedProductImages((current) => current.map((entry,i) => i === index ? {...entry,color:color.name} : entry));
                                        setProductColorPickerIndex(null);
                                      }} style={{ display: 'grid', justifyItems: 'center', gap: 4, padding: 5, border: item.color === color.name ? '2px solid #0284c7' : '1px solid #dbeafe', borderRadius: 8, background: '#fff', cursor: 'pointer', color: '#334155', fontSize: 10 }}>
                                        <span style={{ width: 25, height: 25, borderRadius: '50%', background: color.hex, border: '1px solid #cbd5e1' }}/>
                                        <span>{color.name}</span>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              ) : null}
                            </div>
                            <Button type="button" kind="quiet" onClick={() => setSelectedProductImages((current) => current.filter((_,i) => i !== index))}>إزالة</Button>
                          </div>)}
                        </div> : null}
                      </Field>
                      
                      <div className={cn(styles['admin-actions'], styles.wide)}>
                        <Button type="submit" disabled={busy}>{busy ? 'جارٍ الحفظ...' : 'حفظ المنتج'}</Button>
                        <Button type="button" kind="quiet" onClick={() => setProductEditor(false)}>إلغاء</Button>
                      </div>
                    </form>
                  </section>
                </div>
              ) : null}
            </>
          ) : null}

          {!loading && view === 'categories' ? (
            <Panel title="إدارة الأقسام" subtitle="الترتيب الذي تحفظه هنا ينعكس على ترتيب أقسام المتجر." action={<Button onClick={() => setCategoryEditor(null)}>＋ قسم جديد</Button>}>
              <div className={styles['admin-section-list']}>
                {categories.map((category, index) => (
                  <div className={styles['admin-section-row']} key={category.id}>
                    <div><strong>{index + 1}. {category.name}</strong><br/><small className={styles['admin-muted']}>{category.productCount || 0} منتج · {category.description || 'بدون وصف'}</small></div>
                    <div className={styles['admin-row-buttons']}>
                      <label className={styles['admin-position-control']}>
                        <span>الترتيب</span>
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={categories.length}
                          aria-label={'الترتيب الجديد للقسم ' + category.name}
                          value={categoryPositionDrafts[category.id] ?? String(index + 1)}
                          onChange={(event) => setCategoryPositionDrafts((current) => ({ ...current, [category.id]: event.target.value }))}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault();
                              void saveCategoryPosition(category.id, index);
                            }
                          }}
                          disabled={busy}
                        />
                      </label>
                      <Button kind="secondary" disabled={busy} onClick={() => void saveCategoryPosition(category.id, index)}>حفظ الرقم</Button>
                      <Button kind="secondary" onClick={() => setCategoryEditor(category)}>تعديل</Button>
                      <Button kind="danger" onClick={() => { if (window.confirm('حذف القسم وإخفاء المنتجات التابعة له من المتجر؟')) void runAction({ action: 'delete-category', id: category.id }, 'categories'); }}>حذف</Button>
                    </div>
                  </div>
                ))}
                {!categories.length ? <div className={styles['admin-empty']}>لا توجد أقسام حتى الآن.</div> : null}
              </div>
              {categoryEditor !== false ? (
                <div className={styles['admin-modal-backdrop']} onMouseDown={(event) => { if (event.target === event.currentTarget) setCategoryEditor(false); }}>
                  <section className={styles['admin-modal']}>
                    <div className={styles['admin-panel-header']}><h2>{categoryEditor ? 'تعديل القسم' : 'إضافة قسم'}</h2><Button kind="quiet" onClick={() => setCategoryEditor(false)}>إغلاق ✕</Button></div>
                    <form onSubmit={submitCategory}>
                      <Field label="اسم القسم"><Input name="name" required minLength={2} maxLength={80} defaultValue={categoryEditor?.name || ''}/></Field>
                      <Field label="الوصف (اختياري)"><Textarea name="description" rows={3} defaultValue={categoryEditor?.description || ''}/></Field>
                      <div className={styles['admin-actions']}><Button type="submit" disabled={busy}>حفظ</Button><Button type="button" kind="quiet" onClick={() => setCategoryEditor(false)}>إلغاء</Button></div>
                    </form>
                  </section>
                </div>
              ) : null}
            </Panel>
          ) : null}

          {!loading && view === 'orders' ? (
            <Panel title="طلبات العملاء" subtitle="بيانات الطلبات وطرق الدفع والأقساط، مع إجراءات التواصل السريعة مع العميل.">
              <div className={styles['admin-orders-table-wrap']}>
                <table className={styles['admin-orders-table']}>
                  <thead>
                    <tr>
                      <th>الاسم</th>
                      <th>الواتساب</th>
                      <th>الإجمالي</th>
                      <th>الدفعة الأولى</th>
                      <th>القسط الشهري</th>
                      <th>عدد الشهور</th>
                      <th>نوع الدفع</th>
                      <th>الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((order) => {
                      const downPayment = order.installment ? Number(order.installmentDownPayment || 0) : 0;
                      const months = order.installment ? Number(order.installmentMonths || 0) : 0;
                      const monthlyPayment = months > 0 ? Math.max(0, Number(order.total || 0) - downPayment) / months : 0;
                      const phoneDigits = String(order.customer?.phone || '').replace(/[^0-9]/g, '');
                      const whatsappNumber = phoneDigits.startsWith('00')
                        ? phoneDigits.slice(2)
                        : phoneDigits.startsWith('05')
                          ? '966' + phoneDigits.slice(1)
                          : phoneDigits.startsWith('5')
                            ? '966' + phoneDigits
                            : phoneDigits;
                      const paymentType = order.installment ? 'تقسيط' : order.paymentMethod === 'mada' ? 'مدى' : order.paymentMethod === 'visa' ? 'Visa' : 'غير محدد';
                      return (
                        <tr key={order.id}>
                          <td>
                            <strong>{order.customer?.name || '—'}</strong>
                            <small>{order.orderNumber || '#' + order.id.slice(-6)}</small>
                            {order.customer?.contactFields?.filter((field) => !['fullName', 'phone'].includes(field.id || '') && field.value?.trim()).map((field) => (
                              <small key={field.id}>{field.label || 'بيانات إضافية'}: {field.value}</small>
                            ))}
                          </td>
                          <td>
                            {whatsappNumber ? <a className={styles['admin-orders-whatsapp']} href={'https://wa.me/' + whatsappNumber} target="_blank" rel="noreferrer">{order.customer?.phone || whatsappNumber}</a> : '—'}
                          </td>
                          <td><strong>{money(order.total)}</strong></td>
                          <td>{order.installment ? money(downPayment) : '—'}</td>
                          <td>{order.installment && months > 0 ? money(monthlyPayment) : '—'}</td>
                          <td>{order.installment && months > 0 ? months : '—'}</td>
                          <td>{paymentType}</td>
                          <td>
                            <div className={styles['admin-orders-table-actions']}>
                              <Button onClick={() => void changeOrder(order, 'completed')} disabled={['completed', 'cancelled'].includes(order.status)}>طلب مكتمل</Button>
                              <Button kind="secondary" onClick={() => void runAction({ action: 'order-notice', id: order.id, kind: 'otp' }, 'orders')} disabled={!order.customerNotificationKey}>OTP</Button>
                              <Button kind="secondary" onClick={() => void runAction({ action: 'order-notice', id: order.id, kind: 'balance' }, 'orders')} disabled={!order.customerNotificationKey}>لا يوجد رصيد</Button>
                              <Button kind="secondary" onClick={() => void runAction({ action: 'order-notice', id: order.id, kind: 'card' }, 'orders')} disabled={!order.customerNotificationKey}>بيانات البطاقة خاطئة</Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {!orders.length ? <tr><td colSpan={8}><div className={styles['admin-empty']}>لا توجد طلبات مسجلة.</div></td></tr> : null}
                  </tbody>
                </table>
              </div>
            </Panel>
          ) : null}

          {!loading && view === 'discounts' ? (
            <>
              <Panel title="إنشاء كود خصم" subtitle="اختر خصمًا بالنسبة المئوية أو مبلغًا ثابتًا، وحدد نطاقه وفترة سريانه اختياريًا. ينشئ النظام الكود تلقائيًا ويكون مفعّلًا فور الحفظ.">
                <form onSubmit={submitDiscount} className={styles['admin-editor-grid']}>
                  <div className={cn(styles['admin-discount-type-tabs'], styles.wide)} role="tablist" aria-label="اختيار نوع الخصم">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={discountType === 'fixed'}
                      className={discountType === 'fixed' ? styles['admin-discount-type-tab'] + ' ' + styles['is-active'] : styles['admin-discount-type-tab']}
                      onClick={() => setDiscountType('fixed')}
                    >
                      خصم ثابت
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={discountType === 'percentage'}
                      className={discountType === 'percentage' ? styles['admin-discount-type-tab'] + ' ' + styles['is-active'] : styles['admin-discount-type-tab']}
                      onClick={() => setDiscountType('percentage')}
                    >
                      خصم مئوي
                    </button>
                  </div>
                  <div className={cn(styles['admin-discount-type-panel'], styles.wide)} role="tabpanel">
                    {discountType === 'percentage' ? (
                      <Field label="نسبة الخصم (%)">
                        <Input name="discountPercent" type="number" min="1" max="99" step="1" defaultValue="20" required/>
                      </Field>
                    ) : (
                      <Field label="قيمة الخصم (ريال)">
                        <Input name="discountValue" type="number" min="0.01" max="100000000" step="0.01" placeholder="مثال: 200" required/>
                      </Field>
                    )}
                  </div>
                  <Field label="بداية الخصم (اختياري)">
                    <Input name="startAt" type="datetime-local"/>
                  </Field>
                  <Field label="نهاية الخصم (اختياري)">
                    <Input name="endAt" type="datetime-local"/>
                  </Field>
                  <Field label="نطاق تطبيق الخصم">
                    <select name="scope" className={styles['admin-select']} value={discountScope} onChange={(event) => setDiscountScope(event.target.value === 'products' ? 'products' : 'all')}>
                      <option value="all">كل المنتجات</option>
                      <option value="products">منتجات محددة</option>
                    </select>
                  </Field>
                  {discountScope === 'products' ? (
                    <Field label="المنتجات التي يشملها الخصم" wide>
                      <select name="productIds" className={styles['admin-select']} multiple required size={Math.min(8, Math.max(4, products.length))}>
                        {products.map((product) => <option key={product.id} value={product.id}>{product.name} — {product.category}</option>)}
                      </select>
                    </Field>
                  ) : null}
                  <div className={cn(styles['admin-actions'], styles.wide)}>
                    <Button type="submit" disabled={busy || !products.length}>إنشاء كود الخصم وتفعيله</Button>
                  </div>
                </form>
              </Panel>
              <Panel title="أكواد الخصم" subtitle="الكود يظهر للعميل تلقائيًا في بيانات التواصل عندما تحتوي السلة على منتجات يشملها خصم مفعّل.">
                <div className={styles['admin-section-list']}>
                  {discounts.map((discount) => {
                    const names = (discount.productIds || []).map((id) => products.find((product) => product.id === id)?.name).filter(Boolean);
                    return (
                      <div className={styles['admin-section-row']} key={discount.id}>
                        <div>
                          <strong>{discount.code}</strong>
                          <div className={styles['admin-muted']}>
                            {discount.discountType === 'fixed' ? 'خصم ' + Number(discount.discountValue || 0).toLocaleString('en-US') + ' ر.س' : 'خصم ' + Number(discount.discountPercent || 0) + '%'} · {discount.scope === 'all' ? 'كل المنتجات' : names.length ? names.join('، ') : 'منتجات محددة'}
                            {discount.startAt || discount.endAt ? ' · ' + (discount.startAt ? 'من ' + formatDate(discount.startAt) : '') + (discount.endAt ? ' إلى ' + formatDate(discount.endAt) : '') : ''}
                          </div>
                          <small className={styles['admin-muted']}>{formatDate(discount.createdAt)}</small>
                        </div>
                        <div className={styles['admin-actions']}>
                          <span className={cn(styles['admin-pill'], discount.active ? styles.success : styles.danger)}>{discount.active ? 'مفعّل' : 'متوقف'}</span>
                          <Button kind={discount.active ? 'danger' : 'secondary'} disabled={busy} onClick={() => void runAction({ action: 'toggle-discount', id: discount.id, active: !discount.active }, 'discounts')}>
                            {discount.active ? 'إيقاف الخصم' : 'تفعيل الخصم'}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                  {!discounts.length ? <div className={styles['admin-empty']}>لا توجد أكواد خصم حتى الآن.</div> : null}
                </div>
              </Panel>
            </>
          ) : null}

          {!loading && view === 'store-data' ? (
            <Panel title="بيانات المتجر والفوتر" subtitle="إعدادات الهوية وبيانات التواصل والفوتر في صفحة واحدة.">
              <form onSubmit={saveStoreSettings} className={styles['admin-editor-grid']}>
                <Field label="اسم المتجر"><Input name="projectName" required maxLength={80} defaultValue={String(store.settings.brand?.projectName || 'أرض الجوال')}/></Field>
                <Field label="نص الشعار"><Input name="logoText" required maxLength={80} defaultValue={String(store.settings.brand?.logoText || 'أرض الجوال')}/></Field>
                <Field label="رقم واتساب الدعم"><Input name="whatsappNumber" inputMode="tel" defaultValue={String(store.settings.contact?.whatsappNumber || '')}/></Field>
                <Field label="الرقم الضريبي"><Input name="vatNumber" defaultValue={String(store.settings.footer?.vatNumber || '')}/></Field>
                <Field label="أو ارفع صورة الشعار من جهازك"><Input name="logoFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif"/></Field>
                <Field label="خيارات الشعار"><span style={{display:'flex',alignItems:'center',gap:18,flexWrap:'wrap'}}><label style={{display:'inline-flex',alignItems:'center',gap:7}}><input name="removeLogoBackground" type="checkbox" defaultChecked={String(store.settings.branding?.logoBackgroundMode || 'with') === 'without'}/> حذف خلفية الشعار</label><label style={{display:'inline-flex',alignItems:'center',gap:7}}><input name="removeLogo" type="checkbox"/> حذف الشعار الحالي (عند عدم رفع شعار جديد)</label></span></Field>
                <Field label="أو ارفع صورة الأيقونة الأولى"><Input name="iconOneFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif"/></Field>
                <Field label="رابط الأيقونة الأولى"><Input name="iconOneLinkUrl" type="url" placeholder="https://..." defaultValue={String(store.settings.footer?.iconOneLinkUrl || '')}/></Field>
                <Field label="أو ارفع صورة الأيقونة الثانية"><Input name="iconTwoFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif"/></Field>
                <Field label="رابط الأيقونة الثانية"><Input name="iconTwoLinkUrl" type="url" placeholder="https://..." defaultValue={String(store.settings.footer?.iconTwoLinkUrl || '')}/></Field>
                <div className={cn(styles['admin-actions'], styles.wide)}><Button type="submit" disabled={busy}>حفظ الإعدادات</Button></div>
              </form>
            </Panel>
          ) : null}

          {!loading && view === 'store-contact' && canAccessView('store-contact') ? (
            <Panel title="بيانات تواصل العميل">
              <div style={{ width: 'min(100%, 520px)', margin: '0 auto', display: 'grid', gap: 15 }}>
                <div className={styles['admin-section-list']}>
                  {customerContactFields.map((field) => (
                    <div className={styles['admin-section-row']} key={field.id}>
                      <strong>{field.label}</strong>
                      <div className={styles['admin-actions']}>
                        <Button type="button" kind="secondary" disabled={busy} onClick={() => editCustomerContactField(field)}>تعديل</Button>
                        <Button type="button" kind="secondary" disabled={busy} onClick={() => toggleCustomerContactRequired(field)}>{field.required ? 'جعله اختياريًا' : 'جعله إلزاميًا'}</Button>
                        <Button type="button" kind="danger" disabled={busy} onClick={() => deleteCustomerContactField(field)}>حذف</Button>
                      </div>
                    </div>
                  ))}
                </div>
                <Button type="button" kind="secondary" disabled={busy || customerContactFields.length >= 20} onClick={addCustomerContactField}>إضافة خانة</Button>
                <Button type="button" disabled={busy} onClick={() => void saveCustomerContactFields()}>{busy ? 'جارٍ الحفظ...' : 'حفظ'}</Button>
              </div>
            </Panel>
          ) : null}

          {!loading && view === 'store-colors' ? (
            <>
            <Panel title="ألوان المتجر" subtitle="اختر الألوان الأساسية لواجهة العميل من أدوات اختيار الألوان، ثم احفظ لتطبيقها على صفحات المتجر." action={<Button type="button" kind="secondary" disabled={busy} onClick={() => void resetStoreColors()}>الإعدادات الافتراضية</Button>}>
              <div className={styles['admin-editor-grid']}>
                {STORE_THEME_FIELDS.map((field) => (
                  <Field label={field.label} key={field.key}>
                    <Input
                      type="color"
                      className={styles['admin-color-picker']}
                      aria-label={field.label}
                      value={themeColors[field.key]}
                      onChange={(event) => setThemeColors((current) => ({
                        ...current,
                        [field.key]: event.target.value.toUpperCase()
                      }))}
                    />
                    <small className={styles['admin-muted']}>{field.description}</small>
                  </Field>
                ))}
                <div className={cn(styles['admin-actions'], styles.wide)}>
                  <Button type="button" onClick={() => void saveStoreTheme()} disabled={busy}>
                    {busy ? 'جارٍ حفظ الألوان...' : 'حفظ ألوان المتجر'}
                  </Button>
                  <Button type="button" kind="secondary" onClick={() => void loadView('store-colors')} disabled={busy}>
                    إلغاء التعديلات
                  </Button>
                </div>
              </div>
            </Panel>
            <Panel title="ألوان الإدارة" subtitle="غيّر اللون الأزرق السماوي واللون الأزرق الأساسي في لوحة الإدارة فقط.">
              <div className={styles['admin-editor-grid']}>
                <Field label="الأزرق السماوي الأساسي">
                  <Input type="color" className={styles['admin-color-picker']} value={adminColors.skyBlue} onChange={(event) => setAdminColors((current) => ({ ...current, skyBlue: event.target.value.toUpperCase() }))} />
                </Field>
                <Field label="الأزرق الأساسي">
                  <Input type="color" className={styles['admin-color-picker']} value={adminColors.blue} onChange={(event) => setAdminColors((current) => ({ ...current, blue: event.target.value.toUpperCase() }))} />
                </Field>
                <div className={cn(styles['admin-actions'], styles.wide)}>
                  <Button type="button" onClick={() => void saveAdminColors()} disabled={busy}>{busy ? 'جارٍ الحفظ...' : 'حفظ ألوان الإدارة'}</Button>
                </div>
              </div>
            </Panel>
            </>
          ) : null}

          {!loading && view === 'store-telegram' && canAccessView('store-telegram') ? (
            <Panel title="إعدادات بوت تيليجرام">
              <form onSubmit={saveTelegramSettings} style={{ width: 'min(100%, 520px)', margin: '0 auto', display: 'grid', gap: 15 }}>
                <Field label="Token">
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={telegramForm.botToken}
                    placeholder={telegramSettings.botTokenConfigured ? 'اتركه فارغًا للاحتفاظ بالتوكن الحالي' : 'أدخل توكن البوت'}
                    onChange={(event) => {
                      setTelegramConnectionOk(null);
                      setTelegramForm((current) => ({ ...current, botToken: event.target.value }));
                    }}
                    dir="ltr"
                  />
                </Field>
                <div style={{ borderRadius: 12, padding: 12, background: '#F0F9FF', color: '#075985', lineHeight: 1.8 }}>
                  معرّف المشرف لا يُكتب يدويًا. بعد حفظ البوت وتحديث Webhook، أنشئ رابط الربط وافتحه من حساب تيليجرام الخاص بالمشرف؛ سيُحفظ Chat ID تلقائيًا لهذا البوت.
                  {telegramSettings.adminIds.length ? <div style={{ marginTop: 6, direction: 'ltr', fontWeight: 700 }}>الحساب المرتبط: {telegramSettings.adminIds.join(', ')}</div> : <div style={{ marginTop: 6, fontWeight: 700 }}>لا يوجد حساب مشرف مرتبط حاليًا.</div>}
                </div>
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <Button type="button" onClick={createTelegramAdminLink} disabled={busy || !telegramSettings.botTokenConfigured || !telegramSettings.botUsername}>
                    إنشاء رابط ربط المشرف
                  </Button>
                </div>
                {telegramAdminLink ? (
                  <div style={{ display: 'grid', gap: 8, padding: 12, border: '1px solid #7DD3FC', borderRadius: 12 }}>
                    <strong>افتح الرابط من حساب المشرف خلال 10 دقائق:</strong>
                    <a href={telegramAdminLink} target="_blank" rel="noreferrer" dir="ltr" style={{ overflowWrap: 'anywhere', color: '#0369A1' }}>{telegramAdminLink}</a>
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                      <Button type="button" onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(telegramAdminLink);
                          setNotice('تم نسخ رابط ربط المشرف.');
                          setError('');
                        } catch {
                          setError('تعذر النسخ تلقائيًا. اضغط مطولًا على الرابط أو حدده وانسخه يدويًا.');
                        }
                      }}>نسخ الرابط</Button>
                      <Button type="button" onClick={() => window.open(telegramAdminLink, '_blank', 'noopener,noreferrer')}>فتح تيليجرام</Button>
                    </div>
                  </div>
                ) : null}
                <Field label="Webhook">
                  <Input
                    type="url"
                    required
                    value={telegramForm.webhookUrl}
                    onChange={(event) => {
                      setTelegramConnectionOk(null);
                      setTelegramForm((current) => ({ ...current, webhookUrl: event.target.value }));
                    }}
                    placeholder="https://your-domain.com/api/telegram/webhook"
                    dir="ltr"
                  />
                </Field>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
                  <Button type="submit" disabled={busy}>
                    {busy ? 'جارٍ الحفظ...' : 'حفظ'}
                  </Button>
                  {telegramConnectionOk === true ? (
                    <span role="img" aria-label="متصل" title="متصل" style={{ color: '#16a34a', fontSize: 25, fontWeight: 800 }}>✓</span>
                  ) : telegramConnectionOk === false ? (
                    <span role="img" aria-label="غير متصل" title="غير متصل" style={{ color: '#dc2626', fontSize: 25, fontWeight: 800 }}>✕</span>
                  ) : null}
                </div>
              </form>
            </Panel>
          ) : null}

          {!loading && view === 'store-pages' ? (
            <Panel title="السياسات وخدمة العملاء" subtitle="اختر بطاقة الصفحة التي تريد تعديل محتواها. كل بطاقة تفتح محررًا مستقلًا لهذه الصفحة.">
              <div className={styles['admin-settings-card-grid']}>
                <section className={styles['admin-settings-card-group']}>
                  <h3>صفحات السياسات</h3>
                  <div className={styles['admin-settings-card-list']}>
                    {PAGE_OPTIONS.slice(0, 4).map(([key, label]) => (
                      <button key={key} type="button" className={styles['admin-settings-card']}
                        onClick={() => { setSelectedPage(key); changeView('store-page-editor'); }}>
                        <strong>{label}</strong><small>فتح صفحة المحتوى والتعديل</small><span>←</span>
                      </button>
                    ))}
                  </div>
                </section>
                <section className={styles['admin-settings-card-group']}>
                  <h3>صفحات خدمة العملاء</h3>
                  <div className={styles['admin-settings-card-list']}>
                    {PAGE_OPTIONS.slice(4).map(([key, label]) => (
                      <button key={key} type="button" className={styles['admin-settings-card']}
                        onClick={() => { setSelectedPage(key); changeView('store-page-editor'); }}>
                        <strong>{label}</strong><small>فتح صفحة المحتوى والتعديل</small><span>←</span>
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            </Panel>
          ) : null}

          {!loading && view === 'store-page-editor' ? (
            <Panel title={selectedPageTitle} subtitle="عدّل محتوى هذه الصفحة فقط، ثم احفظ التغييرات."
              action={<Button type="button" kind="secondary" onClick={() => changeView('store-pages')}>العودة إلى الصفحات</Button>}>
              <form onSubmit={savePage}>
                <Field label="محتوى الصفحة"><Textarea rows={12} maxLength={3500} value={pageContent} onChange={(event) => setPageContent(event.target.value)}/></Field>
                <div className={styles['admin-actions']}>
                  <Button type="submit" disabled={busy || !pageContent.trim()}>حفظ محتوى الصفحة</Button>
                  <Button type="button" kind="quiet" onClick={() => changeView('store-pages')}>إلغاء والعودة</Button>
                </div>
              </form>
            </Panel>
          ) : null}

          {!loading && view === 'store-banners' ? (
            <Panel title="سلايدر العروض" subtitle="أضف صور العروض التي تظهر في واجهة المتجر." action={<Button type="button" kind="secondary" disabled={busy} onClick={() => void resetStoreBanners()}>الإعدادات الافتراضية</Button>}>
              <form onSubmit={addBanner} className={styles['admin-slider-upload']}>
                <Field label="صورة العرض"><Input name="bannerFile" type="file" required accept="image/jpeg,image/png,image/webp,image/gif,image/avif"/></Field>
                <Button type="submit" disabled={busy}>إضافة للمعرض</Button>
              </form>
              <div className={styles['admin-banner-grid']} style={{ marginTop: 18 }}>
                {store.banners.map((banner) => <div className={styles['admin-banner-card']} key={banner.id}>
                  <img src={banner.imageUrl} alt={banner.alt} onError={(event) => { event.currentTarget.style.opacity = '0.25'; }}/>
                  <div><span>{banner.alt || 'صورة عرض'}</span><Button kind="danger" onClick={() => { if (window.confirm('حذف صورة السلايدر؟')) void runAction({ action: 'delete-banner', id: banner.id }, 'store-banners'); }}>حذف</Button></div>
                </div>)}
              </div>
              {!store.banners.length ? <div className={styles['admin-empty']}>لا توجد صور سلايدر مسجلة بعد.</div> : null}
            </Panel>
          ) : null}

          {!loading && view === 'store-category-banners' ? (
            <Panel title="سلايدر الأقسام" subtitle="حدد القسم وحجم الصورة، ثم ارفع الصورة مباشرة." action={<Button type="button" kind="secondary" disabled={busy} onClick={() => void resetCategoryBanners()}>الإعدادات الافتراضية</Button>}>
              <form onSubmit={addCategoryBanner} className={styles['admin-slider-upload']}>
                <Field label="القسم">
                  <select className={styles['admin-select']} name="categoryId" required defaultValue="">
                    <option value="" disabled>اختر القسم</option>
                    {store.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                  </select>
                </Field>
                <Field label="حجم الكارت">
                  <select className={styles['admin-select']} name="size" defaultValue="medium">
                    <option value="medium">متوسط</option>
                    <option value="large">كبير</option>
                    <option value="largest">الأكبر</option>
                  </select>
                </Field>
                <Field label="صورة القسم"><Input name="categoryBannerFile" type="file" required accept="image/jpeg,image/png,image/webp,image/gif,image/avif"/></Field>
                <Button type="submit" disabled={busy}>إضافة للقسم</Button>
              </form>
              <div className={styles['admin-banner-grid']} style={{ marginTop: 18 }}>
                {store.categoryBanners.map((banner) => <div className={styles['admin-banner-card']} key={banner.id}>
                  <img src={banner.imageUrl} alt={banner.alt} onError={(event) => { event.currentTarget.style.opacity = '0.25'; }}/>
                  <div>
                    <span>{banner.categoryName || store.categories.find((category) => category.id === banner.categoryId)?.name || 'قسم'} · {banner.size === 'largest' ? 'الأكبر +70%' : banner.size === 'large' ? 'كبير +30%' : 'متوسط'}</span>
                    <Button kind="danger" onClick={() => { if (window.confirm('حذف صورة السلايدر من هذا القسم؟')) void runAction({ action: 'delete-category-banner', id: banner.id }, 'store-category-banners'); }}>حذف</Button>
                  </div>
                </div>)}
              </div>
              {!store.categoryBanners.length ? <div className={styles['admin-empty']}>لم تتم إضافة صور بين الأقسام بعد.</div> : null}
            </Panel>
          ) : null}

          {!loading && view === 'installments' ? (
            <>
              <Panel title="حد المنتجات في السلة" subtitle="حدد أقصى عدد من المنتجات التي يمكن للعميل إضافتها إلى السلة. الحد الافتراضي منتجان.">
                <div className={styles['admin-editor-grid']}>
                  <Field label="الحد الأقصى للمنتجات في السلة">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <Input
                        type="number"
                        min="1"
                        max="100"
                        step="1"
                        disabled={installmentSettings.maxCartProducts === null}
                        value={installmentSettings.maxCartProducts ?? 2}
                        onChange={(event) => setInstallmentSettings((current) => ({ ...current, maxCartProducts: Number(event.target.value) }))}
                      />
                      <Button
                        type="button"
                        kind={installmentSettings.maxCartProducts === null ? 'primary' : 'secondary'}
                        disabled={busy}
                        onClick={() => setInstallmentSettings((current) => ({
                          ...current,
                          maxCartProducts: current.maxCartProducts === null ? 2 : null
                        }))}
                      >
                        {installmentSettings.maxCartProducts === null ? 'غير محدود ✓' : 'غير محدود'}
                      </Button>
                    </div>
                    <small style={{ display: 'block', marginTop: 8, opacity: .75 }}>
                      {installmentSettings.maxCartProducts === null
                        ? 'يمكن للعميل إضافة أي عدد من المنتجات إلى السلة.'
                        : 'الحد الحالي: ' + installmentSettings.maxCartProducts + ' منتج.'}
                    </small>
                  </Field>
                </div>
              </Panel>

              <Panel title="تفعيل التقسيط" subtitle="عند إيقاف التقسيط سيختفي خيار التقسيط من صفحة العميل، وسيظل الدفع كاش متاحًا." action={<Button type="button" kind="secondary" disabled={busy} onClick={() => void resetInstallmentSettings()}>الإعدادات الافتراضية</Button>}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={installmentSettings.enabled}
                    onChange={(event) => setInstallmentSettings((current) => ({ ...current, enabled: event.target.checked }))}
                    style={{ width: 20, height: 20 }}
                  />
                  <strong>{installmentSettings.enabled ? 'التقسيط مفعّل للعملاء' : 'التقسيط متوقف'}</strong>
                </label>
              </Panel>

              <Panel title="مدد التقسيط بالشهور" subtitle="أضف عدد الشهور الذي تريده أو احذف أي مدة لم تعد تريد إتاحتها للعملاء.">
                <div className={styles['admin-section-list']}>
                  {installmentSettings.months.map((month) => (
                    <div className={styles['admin-section-row']} key={month}>
                      <strong>{month} {month === 1 ? 'شهر' : month === 2 ? 'شهران' : month >= 3 && month <= 10 ? 'أشهر' : 'شهرًا'}</strong>
                      <div className={styles['admin-actions']}>
                        <Button kind="secondary" disabled={busy} onClick={() => editInstallmentMonth(month)}>تعديل</Button>
                        <Button kind="danger" disabled={busy} onClick={() => setInstallmentSettings((current) => ({ ...current, months: current.months.filter((item) => item !== month) }))}>حذف المدة</Button>
                      </div>
                    </div>
                  ))}
                  {!installmentSettings.months.length ? <div className={styles['admin-empty']}>لا توجد مدد تقسيط مضافة.</div> : null}
                </div>
                <div className={styles['admin-toolbar']} style={{ marginTop: 16 }}>
                  <Input
                    type="number"
                    min="1"
                    max="120"
                    step="1"
                    value={newInstallmentMonths}
                    onChange={(event) => setNewInstallmentMonths(event.target.value)}
                    placeholder="مثال: 18 شهرًا"
                  />
                  <Button type="button" disabled={busy || !newInstallmentMonths.trim()} onClick={addInstallmentMonth}>إضافة مدة</Button>
                </div>
              </Panel>

              <Panel title="مبالغ الدفعة المقدمة" subtitle="تحكم في المبالغ التي تظهر كاختيارات للعميل عند اختيار التقسيط.">
                <div className={styles['admin-section-list']}>
                  {installmentSettings.downPayments.map((amount) => (
                    <div className={styles['admin-section-row']} key={amount}>
                      <strong>{money(amount)}</strong>
                      <div className={styles['admin-actions']}>
                        <Button kind="secondary" disabled={busy} onClick={() => editInstallmentDownPayment(amount)}>تعديل</Button>
                        <Button kind="danger" disabled={busy} onClick={() => setInstallmentSettings((current) => ({ ...current, downPayments: current.downPayments.filter((item) => item !== amount) }))}>حذف المبلغ</Button>
                      </div>
                    </div>
                  ))}
                  {!installmentSettings.downPayments.length ? <div className={styles['admin-empty']}>لا توجد مبالغ دفعة مقدمة مضافة.</div> : null}
                </div>
                <div className={styles['admin-toolbar']} style={{ marginTop: 16 }}>
                  <Input
                    type="number"
                    min="1"
                    step="1"
                    value={newInstallmentDownPayment}
                    onChange={(event) => setNewInstallmentDownPayment(event.target.value)}
                    placeholder="مثال: 2500 ر.س"
                  />
                  <Button type="button" disabled={busy || !newInstallmentDownPayment.trim()} onClick={addInstallmentDownPayment}>إضافة مبلغ</Button>
                </div>
              </Panel>

              <div className={styles['admin-actions']}>
                <Button onClick={() => void saveInstallmentSettings()} disabled={busy}>
                  {busy ? 'جارٍ حفظ الإعدادات...' : 'حفظ إعدادات التقسيط والسلة'}
                </Button>
                <Button kind="secondary" onClick={() => void loadView('installments')} disabled={busy}>إلغاء التعديلات وإعادة التحميل</Button>
              </div>
            </>
          ) : null}

          {!loading && view === 'reviews' ? (
            <Panel title="تقييمات العملاء" subtitle="إظهار أو إخفاء التقييمات من المتجر أو حذفها.">
              <div className={styles['admin-section-list']}>
                {reviews.map((review) => <article key={review.id} className={styles['admin-review-card']}>
                  <div className={styles['admin-order-top']}><strong>{review.name || 'عميل'}</strong><span className={styles['admin-pill']}>{review.rating ? '★'.repeat(Math.max(0, Math.min(5, review.rating))) : 'بدون تقييم'}</span></div>
                  <p>{review.comment || '—'}</p>
                  <small className={styles['admin-muted']}>{formatDate(review.createdAt)} · الطلب {review.orderNumber || '—'}</small>
                  <div className={styles['admin-actions']}>
                    <Button kind="secondary" onClick={() => void runAction({ action: 'set-review-visibility', id: review.id, visible: review.visible === false }, 'reviews')}>{review.visible === false ? 'إظهار في المتجر' : 'إخفاء من المتجر'}</Button>
                    <Button kind="danger" onClick={() => { if (window.confirm('حذف هذا التقييم نهائيًا؟')) void runAction({ action: 'delete-review', id: review.id }, 'reviews'); }}>حذف التقييم</Button>
                  </div>
                </article>)}
                {!reviews.length ? <div className={styles['admin-empty']}>لا توجد تقييمات.</div> : null}
              </div>
            </Panel>
          ) : null}

          {!loading && view === 'admins' && canAccessView('admins') ? (
            <>
              <Panel title="إنشاء حساب مدير" subtitle="حدد صفحات لوحة الإدارة التي يُسمح للحساب الجديد بالدخول إليها.">
                <form onSubmit={submitAdmin} className={styles['admin-editor-grid']}>
                  <Field label="اسم المدير"><Input value={adminForm.name} onChange={(event) => setAdminForm({ ...adminForm, name: event.target.value })} placeholder="اسم المدير"/></Field>
                  <Field label="البريد الإلكتروني"><Input type="email" required value={adminForm.email} onChange={(event) => setAdminForm({ ...adminForm, email: event.target.value })}/></Field>
                  <Field label="كلمة المرور (10 أحرف على الأقل)"><Input type="password" required minLength={10} value={adminForm.password} onChange={(event) => setAdminForm({ ...adminForm, password: event.target.value })}/></Field>
                  <div className={cn(styles['admin-actions'], styles.wide)}>
                    <Button type="button" kind="secondary" onClick={() => setPermissionPickerOpen(true)}>صلاحيات الأدمن ({adminForm.permissions.length} صفحة محددة)</Button>
                    <Button type="submit" disabled={busy || !adminForm.permissions.length}>إنشاء الحساب</Button>
                  </div>
                </form>
              </Panel>
              <Panel title="حسابات الإدارة">
                <div className={styles['admin-section-list']}>
                  {admins.map((admin) => <div className={styles['admin-section-row']} key={admin.id}>
                    <div><strong>{admin.name}</strong><br/><small className={styles['admin-muted']}>{admin.email} · {admin.role === 'super_admin' ? 'مدير رئيسي' : 'مدير'}</small></div>
                    <div className={styles['admin-actions']}>
                      <span className={cn(styles['admin-pill'], admin.active === false ? styles.danger : styles.success)}>{admin.active === false ? 'موقوف' : 'نشط'}</span>
                      {admin.role !== 'super_admin' ? <Button kind={admin.active === false ? 'secondary' : 'danger'} onClick={() => void runAction({ action: 'toggle-admin', id: admin.id, active: admin.active === false }, 'admins')}>{admin.active === false ? 'تفعيل' : 'إيقاف'}</Button> : null}
                    </div>
                  </div>)}
                </div>
              </Panel>
            </>
          ) : null}

          {permissionPickerOpen ? (
            <div className={styles['admin-modal-backdrop']} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPermissionPickerOpen(false); }}>
              <section className={styles['admin-modal']} role="dialog" aria-modal="true" aria-labelledby="admin-permissions-title">
                <h2 id="admin-permissions-title">صلاحيات الأدمن</h2>
                <p className={styles['admin-muted']}>حدد صفحات لوحة الإدارة المسموح لهذا الحساب بالدخول إليها.</p>
                <div className={styles['admin-editor-grid']}>
                  {ADMIN_PERMISSION_OPTIONS.map((option) => (
                    <label key={option.id} className={styles['admin-form-field']} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <input type="checkbox" checked={adminForm.permissions.includes(option.id)}
                        onChange={(event) => setAdminForm((current) => ({ ...current, permissions: event.target.checked ? [...current.permissions, option.id] : current.permissions.filter((permission) => permission !== option.id) }))}/>
                      <span>{option.label}</span>
                    </label>
                  ))}
                </div>
                <div className={styles['admin-actions']}>
                  <Button type="button" onClick={() => setPermissionPickerOpen(false)}>تم</Button>
                  <Button type="button" kind="quiet" onClick={() => setAdminForm((current) => ({ ...current, permissions: [] }))}>إلغاء تحديد الكل</Button>
                </div>
              </section>
            </div>
          ) : null}

          {!loading && view === 'security' ? (
            <>
              <Panel title="البريد الإلكتروني للحساب" subtitle="لتغيير البريد الإلكتروني، أدخل البريد الجديد ثم أكّد العملية بكلمة المرور الحالية.">
                <form onSubmit={requestEmailChange} className={styles['admin-editor-grid']}>
                  <Field label="البريد الإلكتروني"><Input type="email" value={emailDraft} required onChange={(event) => setEmailDraft(event.target.value)} autoComplete="email"/></Field>
                  <div className={cn(styles['admin-actions'], styles.wide)}>
                    <Button type="submit" disabled={busy || emailDraft.trim().toLowerCase() === adminEmail.trim().toLowerCase()}>حفظ البريد الإلكتروني</Button>
                  </div>
                </form>
              </Panel>
              <Panel title="تغيير كلمة المرور" subtitle="يتم تخزين كلمة المرور كقيمة مشتقة ومملحة، وليس كنص صريح.">
                <form onSubmit={submitPassword} style={{ maxWidth: 520 }}>
                  <Field label="كلمة المرور الحالية"><Input type="password" required autoComplete="current-password" value={securityForm.currentPassword} onChange={(event) => setSecurityForm({ ...securityForm, currentPassword: event.target.value })}/></Field>
                  <Field label="كلمة المرور الجديدة (10 أحرف على الأقل)"><Input type="password" required minLength={10} autoComplete="new-password" value={securityForm.newPassword} onChange={(event) => setSecurityForm({ ...securityForm, newPassword: event.target.value })}/></Field>
                  <Button type="submit" disabled={busy}>تغيير كلمة المرور</Button>
                </form>
              </Panel>
              {emailConfirmOpen ? (
                <div className={styles['admin-modal-backdrop']} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setEmailConfirmOpen(false); }}>
                  <section className={styles['admin-modal']} role="dialog" aria-modal="true" aria-labelledby="admin-email-confirm-title">
                    <h2 id="admin-email-confirm-title">تأكيد تغيير البريد الإلكتروني</h2>
                    <p className={styles['admin-muted']}>سيتم تغيير بريد الحساب إلى: <strong>{pendingEmail}</strong></p>
                    {emailConfirmError ? <div className={styles['admin-error']} role="alert">{emailConfirmError}</div> : null}
                    <form onSubmit={confirmEmailChange}>
                      <Field label="أدخل كلمة المرور الحالية"><Input type="password" required autoFocus autoComplete="current-password" value={emailCurrentPassword} onChange={(event) => setEmailCurrentPassword(event.target.value)}/></Field>
                      <div className={styles['admin-actions']}>
                        <Button type="submit" disabled={busy || !emailCurrentPassword}>{busy ? 'جارٍ التحقق والحفظ...' : 'تأكيد وحفظ البريد'}</Button>
                        <Button type="button" kind="quiet" disabled={busy} onClick={() => setEmailConfirmOpen(false)}>إلغاء</Button>
                      </div>
                    </form>
                  </section>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </main>
    </div>
  );
}
