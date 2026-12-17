import { memo, useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Environment, Grid, Lightformer } from '@react-three/drei';
import { Armchair, Pause, Play, RefreshCw } from 'lucide-react';
import { TableModel } from './components/TableModel';
import { ConfigPanel } from './components/ConfigPanel';
import { useTableStore } from './store/tableStore';
import { HOME_DIRECTION, HOME_FOV, PANEL_WIDTH } from './tableView';

const Studio = memo(function Studio() {
  return (
    <>
      <color attach="background" args={['#f5f5f5']} />
      <ambientLight intensity={0.32} />
      <directionalLight position={[-3, 5, 4]} intensity={1.55} color="#fffaf4" />
      <directionalLight position={[4, 2, -1]} intensity={0.65} color="#edf4ff" />
      <directionalLight position={[-1, 5, -6]} intensity={0.85} />

      {/* 只烘焙一次反射环境。宽灯箱照亮桌板，竖条灯勾勒圆柱和倒角。 */}
      <Environment frames={1} resolution={256}>
        <color attach="background" args={['#646971']} />
        <Lightformer position={[-5, 3.4, -1.8]} scale={[5.5, 4, 1]} intensity={1.05} />
        <Lightformer position={[0, 6, 0]} scale={[9, 7, 1]} intensity={1.6} />
        <Lightformer position={[-4, 0, 2]} scale={[1.7, 8, 1]} intensity={1.5} />
        <Lightformer position={[5, 0, 1]} scale={[3, 8, 1]} intensity={1.8} />
        <Lightformer position={[2, 0, -5]} scale={[1.5, 8, 1]} intensity={2.1} />
        <Lightformer position={[0, -4, 0]} scale={[15, 15, 1]} intensity={0.65} />
      </Environment>
      <Grid
        name="floor-grid"
        position={[0, -0.001, 0]}
        renderOrder={-1}
        args={[2, 2]}
        cellSize={0.2}
        cellThickness={0.75}
        cellColor="#E2E2E2"
        sectionSize={1}
        sectionThickness={0.9}
        sectionColor="#D0D0D0"
        fadeFrom={0}
        fadeDistance={6}
        fadeStrength={1.6}
        infiniteGrid
      />
    </>
  );
});

const viewButton = 'flex items-center gap-2 bg-white/90 backdrop-blur-sm px-4 py-2.5 rounded-xl shadow-lg border border-gray-200 text-sm font-medium text-gray-700 hover:bg-white hover:text-[color:var(--primary-color)] transition-colors group';

function App({ visible }: { visible: boolean }) {
  const [showReferences, setShowReferences] = useState(true);
  const [rotating, setRotating] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // 手动调整、载入设计和 AI 更新都从同一个参数入口暂停。
  useEffect(() => useTableStore.subscribe((state, previous) => {
    if (state.parameters !== previous.parameters) setRotating(false);
  }), []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#f5f5f5]">
      <div className="absolute inset-0">
        <Canvas frameloop="demand" gl={{ preserveDrawingBuffer: true }}
          camera={{ position: HOME_DIRECTION, fov: HOME_FOV, near: 0.01 }}>
          <OrbitControls makeDefault enableDamping minDistance={1.2} maxDistance={8}
            onStart={() => setRotating(false)} />
          <Studio />
          <TableModel rotating={visible && rotating} showReferences={showReferences} />
        </Canvas>
      </div>

      <div className="absolute bottom-6 left-6 z-10 flex gap-2">
        <button className={viewButton} onClick={() => window.dispatchEvent(new Event('reset-view'))}>
          <RefreshCw size={16} className="group-hover:rotate-180 transition-transform duration-500" />
          重置视角
        </button>
        <button className={viewButton} onClick={() => setRotating(active => !active)}>
          {rotating ? <Pause size={16} /> : <Play size={16} />}
          {rotating ? '暂停旋转' : '自动旋转'}
        </button>
        <button
          className={`${viewButton} aria-pressed:bg-blue-50 aria-pressed:border-blue-200 aria-pressed:text-blue-600`}
          aria-pressed={showReferences}
          onClick={() => setShowReferences(shown => !shown)}
        >
          <Armchair size={16} />
          尺寸参照
        </button>
      </div>

      {/* Floating Configuration Panel */}
      <div style={{ width: PANEL_WIDTH }} className="absolute top-4 right-4 bottom-4 bg-white rounded-2xl shadow-xl border border-gray-100 flex flex-col overflow-hidden z-20 pointer-events-auto">
        <ConfigPanel />
      </div>
    </div>
  );
}

export default App;
