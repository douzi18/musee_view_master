export function typesetMath() {
  const mj = window.MathJax;
  if (!mj?.typesetPromise) {
    return Promise.resolve();
  }

  const run = () => {
    if (typeof mj.texReset === 'function') {
      mj.texReset();
    }
    if (typeof mj.typesetClear === 'function') {
      mj.typesetClear();
    }
    return mj.typesetPromise();
  };

  if (mj.startup?.promise) {
    return mj.startup.promise.then(run).catch(() => Promise.resolve());
  }
  return run().catch(() => Promise.resolve());
}
