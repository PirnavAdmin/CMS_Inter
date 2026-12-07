/**
 * Central Feature Flag for Hall Tickets in Exam Cell.
 * Set to false by default (hidden from UI).
 *
 * Set `VITE_SHOW_HALL_TICKETS=true` in .env or change `DEFAULT_SHOW_HALL_TICKETS = true` below.
 */

const DEFAULT_SHOW_HALL_TICKETS = false;

export const isHallTicketsVisible = () =>
  import.meta.env?.VITE_SHOW_HALL_TICKETS === "true" || DEFAULT_SHOW_HALL_TICKETS;

export const SHOW_HALL_TICKETS = isHallTicketsVisible();
