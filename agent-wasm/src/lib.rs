use aiesp_agent_core::Agent;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct AgentMachine { inner: Agent }

#[wasm_bindgen]
impl AgentMachine {
    #[wasm_bindgen(constructor)]
    pub fn new(config: &str) -> Result<AgentMachine, JsValue> {
        Agent::from_config(config).map(|inner| Self { inner }).map_err(|error| JsValue::from_str(&error))
    }

    pub fn dispatch(&mut self, event: &str) -> String { self.inner.dispatch_json(event) }

    pub fn snapshot(&self) -> Result<String, JsValue> {
        self.inner.snapshot().map_err(|error| JsValue::from_str(&error))
    }

    pub fn restore(snapshot: &str, context: &str) -> Result<AgentMachine, JsValue> {
        Agent::restore(snapshot, context).map(|inner| Self { inner }).map_err(|error| JsValue::from_str(&error))
    }
}
