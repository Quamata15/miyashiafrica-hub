import { Navigate, useLocation } from "react-router-dom";

// The driver dashboard lives in the main Dashboard (Livreur space); old links keep their parameters (?course=…).
const DriverDashboard = () => {
  const { search } = useLocation();
  const p = new URLSearchParams(search);
  if (!p.get("espace")) p.set("espace", "livreur");
  return <Navigate to={`/dashboard?${p.toString()}`} replace />;
};

export default DriverDashboard;
