import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react';

export interface ComboboxOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface SearchableComboboxProps {
  label: string;
  value: string;
  options: ComboboxOption[];
  onSelect: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  onAddNew?: (newValue: string) => void;
  addNewLabel?: string;
  disallowAddValues?: string[];
  className?: string;
}

export const SearchableCombobox: React.FC<SearchableComboboxProps> = ({
  label,
  value,
  options,
  onSelect,
  placeholder = 'Pilih...',
  searchPlaceholder = 'Ketik untuk mencari...',
  emptyText = 'Tidak ada hasil yang cocok.',
  onAddNew,
  addNewLabel = 'Tambah Mapel',
  disallowAddValues = [],
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.sublabel && opt.sublabel.toLowerCase().includes(q))
    );
  }, [options, query]);

  const trimmedQuery = query.trim();
  const exactExists = useMemo(() => {
    if (!trimmedQuery) return true;
    const lower = trimmedQuery.toLowerCase();
    if (disallowAddValues.some((d) => d.toLowerCase() === lower)) return true;
    return options.some((opt) => opt.label.trim().toLowerCase() === lower);
  }, [disallowAddValues, options, trimmedQuery]);

  const canAddNew = Boolean(onAddNew && trimmedQuery.length > 0 && !exactExists);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, isOpen]);

  useEffect(() => {
    const handleOutside = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, []);

  const handleOpen = () => {
    setIsOpen(true);
    setQuery('');
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handleChoose = (val: string) => {
    onSelect(val);
    setIsOpen(false);
    setQuery('');
  };

  const handleAdd = () => {
    if (!onAddNew || !trimmedQuery) return;
    onAddNew(trimmedQuery);
    setIsOpen(false);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        handleOpen();
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      setQuery('');
      return;
    }

    const totalItems = filteredOptions.length + (canAddNew ? 1 : 0);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalItems > 0) {
        setActiveIndex((prev) => (prev + 1) % totalItems);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalItems > 0) {
        setActiveIndex((prev) => (prev - 1 + totalItems) % totalItems);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex < filteredOptions.length) {
        handleChoose(filteredOptions[activeIndex].value);
      } else if (canAddNew) {
        handleAdd();
      }
    }
  };

  const displayText = selectedOption?.label || value || '';

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <label className="block text-xs font-semibold text-slate-600 mb-1.5">{label}</label>
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          value={isOpen ? query : displayText}
          onFocus={handleOpen}
          onClick={() => {
            if (!isOpen) handleOpen();
          }}
          onChange={(e) => {
            if (!isOpen) setIsOpen(true);
            setQuery(e.target.value);
          }}
          onKeyDown={handleKeyDown}
          placeholder={isOpen ? (displayText ? `Cari... (${displayText})` : searchPlaceholder) : placeholder}
          className={`w-full min-h-[42px] rounded-xl border bg-white pl-9 pr-14 text-xs sm:text-sm font-medium text-slate-900 transition-colors focus:outline-none ${
            isOpen
              ? 'border-emerald-700 ring-2 ring-emerald-700/15'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        />

        <div className="absolute right-2 flex items-center gap-0.5">
          {isOpen && query && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="w-7 h-7 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 flex items-center justify-center"
              aria-label="Bersihkan kata kunci"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (isOpen) {
                setIsOpen(false);
                setQuery('');
              } else {
                handleOpen();
              }
            }}
            className="w-7 h-7 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 flex items-center justify-center"
            aria-label={`Buka daftar ${label}`}
          >
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-150 ${isOpen ? 'rotate-180 text-emerald-700' : ''}`}
            />
          </button>
        </div>
      </div>

      {isOpen && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden"
        >
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
            {filteredOptions.length === 0 ? (
              <div className="px-3.5 py-3 text-xs text-slate-500">{emptyText}</div>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === activeIndex;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleChoose(opt.value)}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`w-full min-h-[42px] px-3.5 py-2 text-left flex items-center justify-between gap-2 transition-colors ${
                      isHighlighted
                        ? 'bg-emerald-50 text-emerald-950'
                        : isSelected
                          ? 'bg-slate-50 text-emerald-900'
                          : 'bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold truncate">{opt.label}</p>
                      {opt.sublabel && (
                        <p className="text-[11px] text-slate-500 truncate">{opt.sublabel}</p>
                      )}
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-emerald-700 shrink-0" />}
                  </button>
                );
              })
            )}

            {canAddNew && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleAdd}
                onMouseEnter={() => setActiveIndex(filteredOptions.length)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 text-left flex items-center gap-2 text-xs sm:text-sm font-semibold transition-colors ${
                  activeIndex === filteredOptions.length
                    ? 'bg-emerald-800 text-white'
                    : 'bg-emerald-50/90 text-emerald-900 hover:bg-emerald-800 hover:text-white'
                }`}
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {addNewLabel} &ldquo;{trimmedQuery}&rdquo;
                </span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
