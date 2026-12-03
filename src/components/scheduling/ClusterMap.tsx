import React, { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, GeoJSON } from 'react-leaflet';
import { colouredMarkerIcon } from "@/lib/mapMarkers";
import L from 'leaflet';
import { OrderData } from '@/pages/JobScheduling';
import { Cluster, ClusterPoint, clusterJobs, getClusterName } from '@/services/clusteringService';
import { DEPOT_LOCATION } from '@/constants/depot';
import { getLegContact } from '@/utils/niDelivery';
import 'leaflet/dist/leaflet.css';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import LassoLayer, { pointInPolygon } from './LassoLayer';
import { Lasso, Plus, Minus, X } from 'lucide-react';

export type MapRouteJob = { orderId: string; type: 'pickup' | 'delivery' };
const toRouteType = (t: 'collection' | 'delivery'): 'pickup' | 'delivery' => t === 'collection' ? 'pickup' : 'delivery';
const routeKey = (orderId: string, t: 'collection' | 'delivery') => `${orderId}-${toRouteType(t)}`;

// Fix Leaflet icon issues
const fixLeafletIcon = () => {
  delete (L.Icon.Default.prototype as any)._getIconUrl;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl: '/leaflet/marker-icon-2x.png',
    iconUrl: '/leaflet/marker-icon.png',
    shadowUrl: '/leaflet/marker-shadow.png',
  });
};

interface ClusterMapProps {
  orders?: OrderData[];
  showClusters?: boolean;
  jobTypeFilter?: 'all' | 'collection' | 'delivery';
  onClusterChange?: (clusters: Cluster[]) => void;
  routeJobKeys?: Set<string>;
  /** Route-style job keys to pick out in violet (e.g. the business being planned) */
  highlightJobKeys?: Set<string>;
  onAddJobs?: (jobs: MapRouteJob[]) => void;
  onRemoveJobs?: (jobs: MapRouteJob[]) => void;
}

// Determine which jobs are needed based on order status
const getJobsForOrder = (order: OrderData): ('collection' | 'delivery')[] => {
  const status = order.status;
  if (['delivered', 'cancelled'].includes(status)) return [];
  const collectionDone =
    order.order_collected === true ||
    !!order.scheduled_pickup_date ||
    ['collected', 'driver_to_delivery', 'delivery_scheduled'].includes(status);
  const deliveryDone = !!order.scheduled_delivery_date || order.is_box_my_bike === true;
  const jobs: ('collection' | 'delivery')[] = [];
  if (!collectionDone) jobs.push('collection');
  if (!deliveryDone) jobs.push('delivery');
  return jobs;
};

// Extract cluster points from orders
const extractClusterPoints = (orders: OrderData[]): ClusterPoint[] => {
  const points: ClusterPoint[] = [];
  
  orders.forEach(order => {
    const jobTypes = getJobsForOrder(order);
    
    jobTypes.forEach(type => {
      const isCollection = type === 'collection';
      const contact = isCollection ? order.sender : getLegContact(order, 'delivery');
      
      if (contact.address?.lat && contact.address?.lon) {
        points.push({
          id: `${order.id}-${type}`,
          lat: contact.address.lat,
          lon: contact.address.lon,
          type,
          orderId: order.id,
          bikeQuantity: order.bike_quantity || 1,
          trackingNumber: order.tracking_number || ''
        });
      }
    });
  });
  
  return points;
};

// Create colored marker icon (bundled pins — no external requests)
const createColoredIcon = (color: string, isCollection: boolean) =>
  colouredMarkerIcon(isCollection ? 'green' : 'red');

// Create cluster centroid icon using div icon
const createCentroidIcon = (color: string, label: string) => {
  return L.divIcon({
    className: 'cluster-centroid-icon',
    html: `<div style="
      background-color: ${color};
      width: 30px;
      height: 30px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: white;
      font-weight: bold;
      font-size: 12px;
      border: 3px solid white;
      box-shadow: 0 2px 5px rgba(0,0,0,0.3);
    ">${label}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -15]
  });
};

const ClusterMap: React.FC<ClusterMapProps> = ({ 
  orders = [], 
  showClusters = true,
  jobTypeFilter = 'all',
  onClusterChange,
  routeJobKeys,
  highlightJobKeys,
  onAddJobs,
  onRemoveJobs
}) => {
  const mapRef = React.useRef<L.Map | null>(null);
  const [lassoOn, setLassoOn] = React.useState(false);
  const [lassoPts, setLassoPts] = React.useState<L.LatLng[]>([]);
  const completeLasso = (poly: L.LatLng[]) => setLassoed(points.filter(p => pointInPolygon(p.lat, p.lon, poly)));
  const [lassoed, setLassoed] = React.useState<ClusterPoint[]>([]);
  const canEdit = !!(onAddJobs && onRemoveJobs);
  const inRoute = (p: ClusterPoint) => !!routeJobKeys?.has(routeKey(p.orderId, p.type));
  const iconFor = (color: string, p: ClusterPoint) => inRoute(p) ? colouredMarkerIcon('blue') : highlightJobKeys?.has(routeKey(p.orderId, p.type)) ? colouredMarkerIcon('violet') : createColoredIcon(color, p.type === 'collection');
  const asJobs = (ps: ClusterPoint[]): MapRouteJob[] => ps.map(p => ({ orderId: p.orderId, type: toRouteType(p.type) }));
  const routeButton = (p: ClusterPoint) => canEdit && (
    inRoute(p)
      ? <Button size="sm" variant="outline" className="mt-2 h-7 w-full" onClick={() => { onRemoveJobs!(asJobs([p])); mapRef.current?.closePopup(); }}><Minus className="h-3 w-3 mr-1" />Remove from route</Button>
      : <Button size="sm" className="mt-2 h-7 w-full" onClick={() => { onAddJobs!(asJobs([p])); mapRef.current?.closePopup(); }}><Plus className="h-3 w-3 mr-1" />Add to route</Button>
  );
  
  useEffect(() => {
    fixLeafletIcon();
  }, []);
  
  useEffect(() => {
    if (mapRef.current) {
      setTimeout(() => {
        mapRef.current?.invalidateSize();
      }, 100);
    }
  }, [orders]);
  
  // Extract points and cluster them
  const { clusters, points } = useMemo(() => {
    const allPoints = extractClusterPoints(orders);
    const extractedPoints = jobTypeFilter === 'all'
      ? allPoints
      : allPoints.filter(p => p.type === jobTypeFilter);
    
    if (!showClusters || extractedPoints.length === 0) {
      return { clusters: [], points: extractedPoints };
    }
    
    const result = clusterJobs(extractedPoints);
    return { clusters: result.clusters, points: extractedPoints };
  }, [orders, showClusters, jobTypeFilter]);
  
  
  // Notify parent of cluster changes
  useEffect(() => {
    if (onClusterChange) {
      onClusterChange(clusters);
    }
  }, [clusters, onClusterChange]);
  
  // Calculate map center
  const center = useMemo(() => {
    if (points.length === 0) {
      return { lat: DEPOT_LOCATION.lat, lng: DEPOT_LOCATION.lon };
    }
    
    const avgLat = points.reduce((sum, p) => sum + p.lat, 0) / points.length;
    const avgLon = points.reduce((sum, p) => sum + p.lon, 0) / points.length;
    
    return { lat: avgLat, lng: avgLon };
  }, [points]);
  
  // Create depot icon
  const depotIcon = new L.Icon({
    iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-black.png',
    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
    shadowSize: [41, 41]
  });

  // Create GeoJSON for cluster connections
  const clusterLines = useMemo(() => {
    if (!showClusters || clusters.length === 0) return null;
    
    const features = clusters.flatMap(cluster => 
      cluster.points.map(point => ({
        type: 'Feature' as const,
        properties: { color: cluster.color },
        geometry: {
          type: 'LineString' as const,
          coordinates: [
            [point.lon, point.lat],
            [cluster.centroid.lon, cluster.centroid.lat]
          ]
        }
      }))
    );
    
    return {
      type: 'FeatureCollection' as const,
      features
    };
  }, [clusters, showClusters]);

  return (
    <div className="space-y-4">
      {/* Cluster Legend */}
      {showClusters && clusters.length > 0 && (
        <div className="flex flex-wrap gap-2 p-3 bg-muted/30 rounded-lg border">
          <span className="text-sm font-medium mr-2">Clusters:</span>
          {clusters.map(cluster => (
            <Badge 
              key={cluster.id} 
              variant="outline"
              style={{ 
                borderColor: cluster.color, 
                backgroundColor: `${cluster.color}20`,
                color: cluster.color
              }}
            >
              {getClusterName(cluster)} ({cluster.points.length} jobs)
            </Badge>
          ))}
          <Badge variant="secondary" className="ml-auto">
            {clusters.length} cluster{clusters.length !== 1 ? 's' : ''} • {points.length} total jobs
          </Badge>
        </div>
      )}
      
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant={lassoOn ? 'default' : 'outline'} onClick={() => { setLassoOn(v => !v); setLassoed([]); setLassoPts([]); }}>
            <Lasso className="h-4 w-4 mr-1" />{lassoOn ? 'Lasso on — click to add points' : 'Lasso'}
          </Button>
          {lassoOn && lassoPts.length > 0 && (
            <>
              <Button size="sm" disabled={lassoPts.length < 3} onClick={() => { completeLasso(lassoPts); setLassoPts([]); }}>Finish shape</Button>
              <Button size="sm" variant="outline" onClick={() => setLassoPts(p => p.slice(0, -1))}>Undo point</Button>
              <Button size="sm" variant="ghost" onClick={() => setLassoPts([])}>Cancel</Button>
            </>
          )}
          {lassoed.length > 0 && (
            <>
              <span className="text-sm font-medium">{lassoed.length} job{lassoed.length === 1 ? '' : 's'} selected</span>
              <Button size="sm" onClick={() => { onAddJobs!(asJobs(lassoed)); setLassoed([]); }}><Plus className="h-4 w-4 mr-1" />Add to route</Button>
              <Button size="sm" variant="outline" onClick={() => { onRemoveJobs!(asJobs(lassoed)); setLassoed([]); }}><Minus className="h-4 w-4 mr-1" />Remove from route</Button>
              <Button size="sm" variant="ghost" onClick={() => setLassoed([])}><X className="h-4 w-4 mr-1" />Clear</Button>
            </>
          )}
          <span className="text-xs text-muted-foreground ml-auto">Blue pins are already in the route</span>
        </div>
      )}
      <div className="h-[400px] w-full rounded-lg overflow-hidden border border-border" id="cluster-map-container">
        <MapContainer 
          center={[center.lat, center.lng]} 
          zoom={6} 
          style={{ height: '100%', width: '100%' }}
          whenCreated={(map) => {
            mapRef.current = map;
          }}
        >
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          />
          
          {/* Cluster connection lines */}
          {clusterLines && (
            <GeoJSON 
              key={JSON.stringify(clusterLines)}
              data={clusterLines as any}
              style={(feature) => ({
                color: feature?.properties?.color || '#3b82f6',
                weight: 1,
                opacity: 0.3,
                dashArray: '5, 5'
              })}
            />
          )}
          
          {/* Depot Marker */}
          <Marker 
            position={[DEPOT_LOCATION.lat, DEPOT_LOCATION.lon]}
            icon={depotIcon}
          >
            <Popup>
              <div className="p-2">
                <p className="font-semibold">🏭 Depot</p>
                <p className="text-sm text-muted-foreground">{DEPOT_LOCATION.address}</p>
              </div>
            </Popup>
          </Marker>
          
          {/* Render cluster centroids */}
          {showClusters && clusters.map(cluster => (
            <Marker
              key={`centroid-${cluster.id}`}
              position={[cluster.centroid.lat, cluster.centroid.lon]}
              icon={createCentroidIcon(cluster.color, String(cluster.points.length))}
            >
              <Popup>
                <div className="p-2">
                  <p className="font-semibold" style={{ color: cluster.color }}>
                    {getClusterName(cluster)} Cluster
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {cluster.points.length} jobs
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Collections: {cluster.points.filter(p => p.type === 'collection').length}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Deliveries: {cluster.points.filter(p => p.type === 'delivery').length}
                  </p>
                </div>
              </Popup>
            </Marker>
          ))}
          
          {/* Render clustered job points */}
          {showClusters && clusters.flatMap(cluster => 
            cluster.points.map(point => (
              <Marker
                key={point.id}
                position={[point.lat, point.lon]}
                icon={iconFor(cluster.color, point)}
              >
              <Popup>
                <div className="p-2">
                  <p className="font-semibold">
                    {point.type === 'collection' ? '📦 Collection' : '🚚 Delivery'}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Bikes: {point.bikeQuantity}
                  </p>
                  {point.trackingNumber && (
                    <a 
                      href={`/tracking/${point.trackingNumber}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-blue-600 hover:underline block mt-1"
                    >
                      #{point.trackingNumber}
                    </a>
                  )}
                  <p className="text-xs mt-1" style={{ color: cluster.color }}>
                    Cluster: {getClusterName(cluster)}
                  </p>
                  {routeButton(point)}
                </div>
              </Popup>
              </Marker>
            ))
          )}
          
          {/* Render non-clustered points if clustering is disabled */}
          {!showClusters && points.map(point => (
            <Marker
              key={point.id}
              position={[point.lat, point.lon]}
              icon={iconFor('#3b82f6', point)}
            >
            <Popup>
              <div className="p-2">
                <p className="font-semibold">
                  {point.type === 'collection' ? '📦 Collection' : '🚚 Delivery'}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Bikes: {point.bikeQuantity}
                </p>
                {point.trackingNumber && (
                  <a 
                    href={`/tracking/${point.trackingNumber}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-blue-600 hover:underline block mt-1"
                  >
                    #{point.trackingNumber}
                  </a>
                )}
                {routeButton(point)}
              </div>
            </Popup>
            </Marker>
          ))}
          <LassoLayer active={lassoOn} points={lassoPts} onPointsChange={setLassoPts} onComplete={completeLasso} />
        </MapContainer>
      </div>
    </div>
  );
};

export default ClusterMap;
