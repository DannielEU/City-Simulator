export interface ZoneInfo {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  owner: string;
}

export interface CityMapData {
  width: number;
  height: number;
  gridWidth: number;
  gridHeight: number;
  highways: number[][];   // [[x1,y1,x2,y2], ...]
  streets: number[][];
  zones: ZoneInfo[];
}
