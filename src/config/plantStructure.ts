/**
 * PLANT STRUCTURE CONFIGURATION (EDIT YOUR REAL ZONES & LINES HERE)
 * -----------------------------------------------------------------
 * Current setup:
 *   - Zone 1: Lines 1–6  (6 lines)
 *   - Zone 2: Lines 7–10 (4 lines)
 *   - Zone 3: Lines 11–15 (5 lines)
 *
 * Total = 15 lines. If one line number should be skipped/removed to make 14,
 * Note: The app starts clean with no demo data so Admin adds zones, lines, and accounts manually.
 */

export interface PlantZoneConfig {
  id: string;
  zoneCode: string;
  name: string;
  description: string;
}

export interface PlantLineConfig {
  id: string;
  lineCode: string;
  name: string;
  zoneId: string;
  department: string;
  description: string;
  capacityPerHour: number;
  defaultDailyTarget: number;
  supervisorName: string;
}

export const PLANT_ZONES: PlantZoneConfig[] = [
  {
    id: 'zone-1',
    zoneCode: 'ZONE-1',
    name: 'Zone 1 (Lines 1–6)',
    description: 'Production Lines 1 through 6',
  },
  {
    id: 'zone-2',
    zoneCode: 'ZONE-2',
    name: 'Zone 2 (Lines 7–10)',
    description: 'Production Lines 7 through 10',
  },
  {
    id: 'zone-3',
    zoneCode: 'ZONE-3',
    name: 'Zone 3 (Lines 11–15)',
    description: 'Production Lines 11 through 15',
  },
];

export const PLANT_LINES: PlantLineConfig[] = [
  // ================= ZONE 1: LINES 1–6 =================
  { id: 'line-1', lineCode: 'LINE-01', name: 'Line 1', zoneId: 'zone-1', department: 'Zone 1 Floor', description: 'Primary assembly line 1', capacityPerHour: 100, defaultDailyTarget: 705, supervisorName: 'Karthik Rao' },
  { id: 'line-2', lineCode: 'LINE-02', name: 'Line 2', zoneId: 'zone-1', department: 'Zone 1 Floor', description: 'Assembly line 2', capacityPerHour: 95, defaultDailyTarget: 640, supervisorName: 'Deepa Sharma' },
  { id: 'line-3', lineCode: 'LINE-03', name: 'Line 3', zoneId: 'zone-1', department: 'Zone 1 Floor', description: 'Assembly line 3', capacityPerHour: 95, defaultDailyTarget: 640, supervisorName: 'Arun Kumar' },
  { id: 'line-4', lineCode: 'LINE-04', name: 'Line 4', zoneId: 'zone-1', department: 'Zone 1 Floor', description: 'Assembly line 4', capacityPerHour: 90, defaultDailyTarget: 600, supervisorName: 'Kavitha R' },
  { id: 'line-5', lineCode: 'LINE-05', name: 'Line 5', zoneId: 'zone-1', department: 'Zone 1 Floor', description: 'Assembly line 5', capacityPerHour: 90, defaultDailyTarget: 600, supervisorName: 'Naveen S' },
  { id: 'line-6', lineCode: 'LINE-06', name: 'Line 6', zoneId: 'zone-1', department: 'Zone 1 Floor', description: 'Assembly line 6', capacityPerHour: 85, defaultDailyTarget: 560, supervisorName: 'Divya Nair' },

  // ================= ZONE 2: LINES 7–10 =================
  { id: 'line-7', lineCode: 'LINE-07', name: 'Line 7', zoneId: 'zone-2', department: 'Zone 2 Floor', description: 'Assembly line 7', capacityPerHour: 85, defaultDailyTarget: 520, supervisorName: 'Ramesh Iyer' },
  { id: 'line-8', lineCode: 'LINE-08', name: 'Line 8', zoneId: 'zone-2', department: 'Zone 2 Floor', description: 'Assembly line 8', capacityPerHour: 110, defaultDailyTarget: 800, supervisorName: 'Suresh Menon' },
  { id: 'line-9', lineCode: 'LINE-09', name: 'Line 9', zoneId: 'zone-2', department: 'Zone 2 Floor', description: 'Assembly line 9', capacityPerHour: 95, defaultDailyTarget: 680, supervisorName: 'Meena Krishnan' },
  { id: 'line-10', lineCode: 'LINE-10', name: 'Line 10', zoneId: 'zone-2', department: 'Zone 2 Floor', description: 'Assembly line 10', capacityPerHour: 90, defaultDailyTarget: 600, supervisorName: 'Prakash Raj' },

  // ================= ZONE 3: LINES 11–15 =================
  { id: 'line-11', lineCode: 'LINE-11', name: 'Line 11', zoneId: 'zone-3', department: 'Zone 3 Floor', description: 'Finishing line 11', capacityPerHour: 85, defaultDailyTarget: 600, supervisorName: 'Sneha Kulkarni' },
  { id: 'line-12', lineCode: 'LINE-12', name: 'Line 12', zoneId: 'zone-3', department: 'Zone 3 Floor', description: 'Finishing line 12', capacityPerHour: 85, defaultDailyTarget: 560, supervisorName: 'Harish V' },
  { id: 'line-13', lineCode: 'LINE-13', name: 'Line 13', zoneId: 'zone-3', department: 'Zone 3 Floor', description: 'Finishing line 13', capacityPerHour: 80, defaultDailyTarget: 520, supervisorName: 'Lakshmi M' },
  { id: 'line-14', lineCode: 'LINE-14', name: 'Line 14', zoneId: 'zone-3', department: 'Zone 3 Floor', description: 'Finishing line 14', capacityPerHour: 90, defaultDailyTarget: 640, supervisorName: 'Santhosh P' },
  { id: 'line-15', lineCode: 'LINE-15', name: 'Line 15', zoneId: 'zone-3', department: 'Zone 3 Floor', description: 'Finishing line 15', capacityPerHour: 85, defaultDailyTarget: 560, supervisorName: 'Revathi K' },
];
