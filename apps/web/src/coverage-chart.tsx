import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Intel } from '@newsroom/shared';
import { number } from './core';

export default function CoverageChart({ history }: { history: Intel['history'] }) {
  return <div className="coverage-chart" dir="ltr"><ResponsiveContainer width="100%" height="100%">
    <AreaChart data={history} margin={{ left: -14, right: 16, bottom: 2, top: 15 }}>
      <defs><linearGradient id="coverage" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#4b6ae7" stopOpacity=".27" /><stop offset="100%" stopColor="#4b6ae7" stopOpacity=".03" /></linearGradient></defs>
      <CartesianGrid vertical={false} stroke="#edf0f6" />
      <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#647188', fontSize: 11 }} />
      <YAxis allowDecimals={false} axisLine={false} tickLine={false} tickFormatter={number} tick={{ fill: '#647188', fontSize: 11 }} />
      <Tooltip formatter={value => [number(Number(value)), 'تعداد مطالب']} />
      <Area type="monotone" dataKey="count" stroke="#4264e7" strokeWidth={2} fill="url(#coverage)" />
    </AreaChart>
  </ResponsiveContainer></div>;
}
