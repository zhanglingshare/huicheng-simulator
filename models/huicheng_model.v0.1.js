window.HC_MODEL_V01 = {
  "schema_version": "huicheng_model.v0.1",
  "version": "v0.1",
  "status": "archived_baseline（2026-12-30 前线上口径快照，只读保留可回退）",
  "kernel_version": "kernel v1（model.js 未改动）",
  "seed": 42,
  "N": 20000,
  "base": 632.7,
  "target": 1500,
  "noise_sd": 0.08,
  "scope": {
    "space": "惠城高新区",
    "indicator": "规上工业总产值",
    "time": "2030（官方公开目标：突破 1500 亿元；模型仅作参考刻度，非硬约束）",
    "status": "locked_by_decision"
  },
  "paths": [
    {
      "name": "新投产项目",
      "mu": 500,
      "sd": 100,
      "color": "#3b82f6"
    },
    {
      "name": "三大集群",
      "mu": 200,
      "sd": 60,
      "color": "#8b5cf6"
    },
    {
      "name": "AI机器人",
      "mu": 100,
      "sd": 40,
      "color": "#06b6d4"
    },
    {
      "name": "服务业带动",
      "mu": 100,
      "sd": 40,
      "color": "#fbbf24"
    },
    {
      "name": "融深融湾",
      "mu": 50,
      "sd": 30,
      "color": "#f87171"
    }
  ],
  "pressures": {
    "delay": {
      "name": "投产延期",
      "color": "#ffb347",
      "levels": [
        {
          "level": 0,
          "label": "不延期",
          "drop_vec": [
            0,
            0,
            0,
            0,
            0
          ]
        },
        {
          "level": 1,
          "label": "1/3晚半年",
          "drop_vec": [
            40,
            0,
            0,
            0,
            0
          ]
        },
        {
          "level": 2,
          "label": "一半晚一年",
          "drop_vec": [
            90,
            0,
            0,
            0,
            0
          ]
        },
        {
          "level": 3,
          "label": "关键项目晚两年",
          "drop_vec": [
            180,
            0,
            0,
            0,
            0
          ]
        }
      ]
    },
    "invest": {
      "name": "招商不及预期",
      "color": "#2ea8ff",
      "levels": [
        {
          "level": 0,
          "label": "100%完成",
          "drop_vec": [
            0,
            0,
            0,
            0,
            0
          ]
        },
        {
          "level": 1,
          "label": "完成80%",
          "drop_vec": [
            0,
            50,
            0,
            0,
            0
          ]
        },
        {
          "level": 2,
          "label": "完成60%",
          "drop_vec": [
            0,
            110,
            0,
            0,
            0
          ]
        },
        {
          "level": 3,
          "label": "完成40%",
          "drop_vec": [
            0,
            170,
            0,
            0,
            0
          ]
        }
      ]
    },
    "export": {
      "name": "外需走弱",
      "color": "#38e085",
      "levels": [
        {
          "level": 0,
          "label": "维持高增长",
          "drop_vec": [
            0,
            0,
            0,
            0,
            0
          ]
        },
        {
          "level": 1,
          "label": "增速降到8%",
          "drop_vec": [
            0,
            0,
            0,
            0,
            30
          ]
        },
        {
          "level": 2,
          "label": "零增长",
          "drop_vec": [
            0,
            0,
            0,
            0,
            70
          ]
        },
        {
          "level": 3,
          "label": "下降10%",
          "drop_vec": [
            0,
            0,
            0,
            0,
            120
          ]
        }
      ]
    },
    "shen": {
      "name": "融深变慢",
      "color": "#a9c6ff",
      "levels": [
        {
          "level": 0,
          "label": "2029如期",
          "drop_vec": [
            0,
            0,
            0,
            0,
            0
          ]
        },
        {
          "level": 1,
          "label": "2030才通",
          "drop_vec": [
            0,
            0,
            0,
            0,
            15
          ]
        },
        {
          "level": 2,
          "label": "2031才通",
          "drop_vec": [
            0,
            0,
            0,
            0,
            30
          ]
        },
        {
          "level": 3,
          "label": "通了客流也低",
          "drop_vec": [
            0,
            0,
            0,
            0,
            45
          ]
        }
      ]
    },
    "dragon": {
      "name": "龙头扩产落空",
      "color": "#ff7a2a",
      "levels": [
        {
          "level": 0,
          "label": "如期扩产",
          "drop_vec": [
            0,
            0,
            0,
            0,
            0
          ]
        },
        {
          "level": 1,
          "label": "扩产落空",
          "drop_vec": [
            0,
            50,
            0,
            0,
            0
          ]
        }
      ]
    },
    "commute": {
      "name": "通勤压力",
      "color": "#ff4d4d",
      "levels": [
        {
          "level": 0,
          "label": "畅通",
          "drop_vec": [
            0,
            0,
            0,
            0,
            0
          ]
        },
        {
          "level": 1,
          "label": "通勤+20%",
          "drop_vec": [
            18,
            0,
            0,
            60,
            0
          ]
        },
        {
          "level": 2,
          "label": "通勤+40%",
          "drop_vec": [
            36,
            0,
            0,
            120,
            0
          ]
        },
        {
          "level": 3,
          "label": "通勤+60%",
          "drop_vec": [
            57,
            0,
            0,
            190,
            0
          ]
        }
      ]
    }
  }
};
