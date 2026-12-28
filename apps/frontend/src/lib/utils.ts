import type { ClassValue } from 'clsx'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** For dialogs: a click on a notice (toast) is not a click outside. */
export function keepOpenForToasts(event: Event) {
  const { target } = event
  if (target instanceof Element && target.closest('[data-sonner-toaster]')) {
    event.preventDefault()
  }
}
