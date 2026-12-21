import { useEffect, useState } from "react";
import { api } from "./services/api";
import { Store, Server, Database, Wifi, CheckCircle2 } from "lucide-react";

interface HealthResponse {
  success: boolean;
  message: string;
  timestamp?: string;
}

function App() {
  const [status, setStatus] = useState("Checking...");
  const [connected, setConnected] = useState(false);
  const [databaseStatus, setDatabaseStatus] = useState("Checking...");
  const [databaseConnected, setDatabaseConnected] = useState(false);

  useEffect(() => {
    api
      .get<HealthResponse>("/api/health")
      .then((response) => {
        setStatus(response.data.message);
        setConnected(response.data.success);
      })
      .catch(() => {
        setStatus("Backend unavailable");
        setConnected(false);
      });

    api
      .get<HealthResponse>("/api/health/db")
      .then((response) => {
        setDatabaseStatus(response.data.message);
        setDatabaseConnected(response.data.success);
      })
      .catch(() => {
        setDatabaseStatus("Database unavailable");
        setDatabaseConnected(false);
      });
  }, []);

  const services = [
    {
      name: "Frontend",
      icon: Store,
      detail: "React + Vite",
      ok: true,
    },
    {
      name: "Backend",
      icon: Server,
      detail: status,
      ok: connected,
    },
    {
      name: "Database",
      icon: Database,
      detail: databaseStatus,
      ok: databaseConnected,
    },
  ];

  return (
    <main className="min-h-screen bg-[#F7F7F5] text-[#191919]">
      <nav className="flex items-center justify-between px-8 py-6 border-b border-gray-200">
        <div className="flex items-center gap-3">
          <div className="bg-[#172B24] text-white p-2 rounded-xl">
            <Store size={22} />
          </div>
          <span className="text-xl font-bold tracking-tight">SmartMenu</span>
        </div>

        <span className="text-sm text-gray-500">Development environment</span>
      </nav>

      <section className="max-w-5xl mx-auto px-6 py-20">
        <div className="mb-12">
          <span className="text-sm font-semibold uppercase tracking-[0.2em] text-emerald-700">
            Restaurant management platform
          </span>

          <h1 className="text-5xl md:text-6xl font-bold tracking-tight mt-5 leading-tight">
            Your restaurant.
            <br />
            <span className="text-emerald-800">Smarter operations.</span>
          </h1>

          <p className="text-gray-500 text-lg mt-6 max-w-xl">
            Manage menus, receive orders, coordinate your kitchen and deliver
            exceptional dining experiences.
          </p>
        </div>

        <div className="bg-white border border-gray-200 rounded-2xl p-7 shadow-sm">
          <div className="flex justify-between items-center mb-7">
            <div>
              <h2 className="text-xl font-semibold">System health</h2>
              <p className="text-sm text-gray-500 mt-1">
                Development connectivity checks
              </p>
            </div>

            <span
              className={`text-xs font-semibold px-3 py-2 rounded-full ${
                connected
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-red-50 text-red-700"
              }`}
            >
              {connected ? "API ONLINE" : "API OFFLINE"}
            </span>
          </div>

          <div className="grid md:grid-cols-3 gap-4">
            {services.map((item) => {
              const Icon = item.icon;

              return (
                <div key={item.name} className="p-5 bg-[#F8F9F7] rounded-xl">
                  <div className="flex justify-between">
                    <Icon size={22} className="text-emerald-800" />
                    {item.ok && (
                      <CheckCircle2
                        size={18}
                        className="text-emerald-600"
                      />
                    )}
                  </div>

                  <h3 className="font-semibold mt-5">{item.name}</h3>
                  <p className="text-xs text-gray-500 mt-1">{item.detail}</p>
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-2 mt-7 text-sm text-gray-500">
            <Wifi size={17} />
            SmartMenu development environment
          </div>
        </div>
      </section>
    </main>
  );
}

export default App;
