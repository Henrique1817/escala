import React from 'react';
import { DayAnalysis } from '../types/schedule';
import { WEEKDAY_INITIALS } from '../utils/time';

interface MonthStripProps {
  year: number;
  monthIndex: number;
  dayAnalyses: DayAnalysis[];
  selectedDay: number;
  onSelectDay: (day: number) => void;
}

export const MonthStrip: React.FC<MonthStripProps> = ({
  dayAnalyses,
  selectedDay,
  onSelectDay,
}) => {
  // Group days by week (Sunday to Saturday, or 1..firstSat, etc.)
  const weeks: { label: string; days: DayAnalysis[] }[] = [];
  let currentWeek: DayAnalysis[] = [];

  dayAnalyses.forEach((da, idx) => {
    currentWeek.push(da);
    if (da.dayOfWeek === 6 || idx === dayAnalyses.length - 1) {
      const first = currentWeek[0].day;
      const last = currentWeek[currentWeek.length - 1].day;
      weeks.push({
        label: first === last ? `${first}` : `${first}-${last}`,
        days: currentWeek,
      });
      currentWeek = [];
    }
  });

  return (
    <div className="bg-white rounded-xl border border-slate-200 px-4 py-2.5 overflow-x-auto thin-scrollbar">
      <div className="flex items-stretch min-w-[880px]">
        <div className="flex-1 flex items-stretch divide-x divide-slate-200">
          {weeks.map((week) => (
            <div key={week.label} className="flex flex-col px-1.5 first:pl-0">
              <div className="text-[10px] font-medium text-slate-400 text-center mb-1">
                {week.label}
              </div>
              <div className="flex items-center gap-0.5">
                {week.days.map((da) => {
                  const isSelected = da.day === selectedDay;
                  return (
                    <button
                      key={da.day}
                      onClick={() => onSelectDay(da.day)}
                      className={`relative w-8 py-1 rounded-lg flex flex-col items-center justify-center transition-all ${
                        isSelected
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      <span
                        className={`text-[10px] font-medium ${
                          isSelected ? 'text-blue-100' : 'text-slate-400'
                        }`}
                      >
                        {WEEKDAY_INITIALS[da.dayOfWeek]}
                      </span>
                      <span className="text-xs font-bold leading-tight">
                        {da.day}
                      </span>
                      {da.isHoliday && (
                        <span
                          className={`text-[8px] font-bold tracking-tight ${
                            isSelected ? 'text-blue-100' : 'text-blue-600'
                          }`}
                        >
                          FER
                        </span>
                      )}
                      {da.alertCount > 0 && (
                        <span className="absolute -top-1 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center border border-white">
                          {da.alertCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
