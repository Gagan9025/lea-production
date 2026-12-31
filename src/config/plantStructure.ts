/**
 * PLANT STRUCTURE CONFIGURATION
 * -----------------------------
 * Real floor setup (3 Zones, 14 Production Lines, 14 Line Supervisors):
 *   - Zone 1 (Z1): L1–L6  (6 lines)
 *   - Zone 2 (Z2): L7–L10 (4 lines)
 *   - Zone 3 (Z3): L11–L14 (4 lines)
 *
 * Total = 14 lines.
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
    name: 'Zone 3 (Lines 11–14)',
    description: 'Production Lines 11 through 14',
  },
];

export const PLANT_LINES: PlantLineConfig[] = [
  // ================= ZONE 1 (Z1): LINES 1–6 =================
  { id: 'line-1', lineCode: 'LINE-01', name: 'Line 1', zoneId: 'zone-1', department: 'Zone 1 Floor', description: 'Production line 1', capacityPerHour: 100, defaultDailyTarget: 705, supervisorName: 'Veena' },
  { id: 'line-2', lineCode: 'LINE-02', name: 'Line 2', zoneId: 'zone-1', department: 'Zone 1 Floor', description: 'Production line 2', capacityPerHour: 100, defaultDailyTarget: 640, supervisorName: 'Jagadheesh' },
  { id: 'line-3', lineCode: 'LINE-03', name: 'Line 3', zoneId: 'zone-1', department: 'Zone 1 Floor', description: 'Production line 3', capacityPerHour: 100, defaultDailyTarget: 640, supervisorName: 'Yashodha' },
  { id: 'line-4', lineCode: 'LINE-04', name: 'Line 4', zoneId: 'zone-1', department: 'Zone 1 Floor', description: 'Production line 4', capacityPerHour: 100, defaultDailyTarget: 600, supervisorName: 'Pradheep' },
  { id: 'line-5', lineCode: 'LINE-05', name: 'Line 5', zoneId: 'zone-1', department: 'Zone 1 Floor', description: 'Production line 5', capacityPerHour: 100, defaultDailyTarget: 600, supervisorName: 'Sujatha' },
  { id: 'line-6', lineCode: 'LINE-06', name: 'Line 6', zoneId: 'zone-1', department: 'Zone 1 Floor', description: 'Production line 6', capacityPerHour: 100, defaultDailyTarget: 560, supervisorName: 'Nagesh' },

  // ================= ZONE 2 (Z2): LINES 7–10 =================
  { id: 'line-7', lineCode: 'LINE-07', name: 'Line 7', zoneId: 'zone-2', department: 'Zone 2 Floor', description: 'Production line 7', capacityPerHour: 100, defaultDailyTarget: 520, supervisorName: 'Suresh' },
  { id: 'line-8', lineCode: 'LINE-08', name: 'Line 8', zoneId: 'zone-2', department: 'Zone 2 Floor', description: 'Production line 8', capacityPerHour: 100, defaultDailyTarget: 800, supervisorName: 'Jayalakshmi' },
  { id: 'line-9', lineCode: 'LINE-09', name: 'Line 9', zoneId: 'zone-2', department: 'Zone 2 Floor', description: 'Production line 9', capacityPerHour: 100, defaultDailyTarget: 680, supervisorName: 'Mangalamma' },
  { id: 'line-10', lineCode: 'LINE-10', name: 'Line 10', zoneId: 'zone-2', department: 'Zone 2 Floor', description: 'Production line 10', capacityPerHour: 100, defaultDailyTarget: 600, supervisorName: 'Jayaram' },

  // ================= ZONE 3 (Z3): LINES 11–14 =================
  { id: 'line-11', lineCode: 'LINE-11', name: 'Line 11', zoneId: 'zone-3', department: 'Zone 3 Floor', description: 'Production line 11', capacityPerHour: 100, defaultDailyTarget: 600, supervisorName: 'Sarasamma' },
  { id: 'line-12', lineCode: 'LINE-12', name: 'Line 12', zoneId: 'zone-3', department: 'Zone 3 Floor', description: 'Production line 12', capacityPerHour: 100, defaultDailyTarget: 560, supervisorName: 'Krishnaveni' },
  { id: 'line-13', lineCode: 'LINE-13', name: 'Line 13', zoneId: 'zone-3', department: 'Zone 3 Floor', description: 'Production line 13', capacityPerHour: 100, defaultDailyTarget: 520, supervisorName: 'Vishalakshi' },
  { id: 'line-14', lineCode: 'LINE-14', name: 'Line 14', zoneId: 'zone-3', department: 'Zone 3 Floor', description: 'Production line 14', capacityPerHour: 100, defaultDailyTarget: 640, supervisorName: 'Harish' },
];
