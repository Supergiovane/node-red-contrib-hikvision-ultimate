

module.exports = function (RED) {
	const { normalizeInputMessageMode, withInputMessage } = require("./utils/inputMessage");

	function hikvisionUltimateXML(config) {
		RED.nodes.createNode(this, config);
		var node = this;
		node.server = RED.nodes.getNode(config.server)
		const isDebug = node.server && node.server.debug;
		const logDebug = (text) => {
			if (isDebug) RED.log.info(`hikvisionUltimateXML: ${text}`);
		};
		node.xmlText = config.xmlText === undefined ? "" : config.xmlText;
		node.path = config.path === undefined ? "" : config.path;
		node.method = config.method === undefined ? "PUT" : config.method;
		// 09/12/2026 Input message handling (issue #107)
		node.inputMessageMode = normalizeInputMessageMode(config.inputMessageMode);


		node.setNodeStatus = ({ fill, shape, text }) => {
			var dDate = new Date();
			node.status({ fill: fill, shape: shape, text: text + " (" + dDate.getDate() + ", " + dDate.toLocaleTimeString() + ")" })
		}

		if (!node.server) {
			node.setNodeStatus({ fill: "red", shape: "ring", text: "Missing/disabled Hikvision config" });
			node.warn("Missing or disabled Hikvision config node: " + (config.server || "not configured"));
			return;
		}

		// Called from config node, to send output to the flow
		node.sendPayload = (_msg, _inputMsg) => {
			if (_msg === null || _msg === undefined) return;
			if (_msg.type !== undefined && _msg.type === 'img') {
				// The payload is an image, exit.
				return;
			}
			node.setNodeStatus({ fill: "green", shape: "ring", text: "Received response" });
			logDebug("Response received from device");
			// 09/12/2026 The response to an input message carries that message (issue #107)
			if (_inputMsg !== undefined && node.inputMessageMode === "merge" && !_msg.hasOwnProperty("payload")) _msg.payload = undefined; // A wrong response has no payload: do not keep the input one
			node.send(_inputMsg !== undefined ? withInputMessage(node.inputMessageMode, _inputMsg, _msg) : _msg);

		}

		this.on('input', function (msg) {

			// Overrides
			if (msg.hasOwnProperty("XML")) node.xmlText = msg.XML;
			if (msg.hasOwnProperty("path")) node.path = msg.path;
			if (msg.hasOwnProperty("method")) node.method = msg.method;

			node.setNodeStatus({ fill: "green", shape: "ring", text: "Send request..." });
			try {
				// Params: _callerNode, _method, _URL, _body, _fromXMLNode
				logDebug(`Sending ${node.method} to ${node.path} (payload length ${node.xmlText.length})`);
				// A caller bound to this input message, so its response carries it
				const caller = Object.create(node);
				caller.sendPayload = (_msg) => node.sendPayload(_msg, msg);
				node.server.request(caller, node.method, node.path, node.xmlText, true);
			} catch (error) {
				logDebug(`Error sending request: ${error.message || error}`);

			}

		});


		node.on("close", function (done) {
			done();
		});

	}

	RED.nodes.registerType("hikvisionUltimateXML", hikvisionUltimateXML);
}
