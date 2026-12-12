struct Calc;

impl Calc {
    fn one(&self, a: i32) -> i32 {
        let b1 = a * 1;
        let c1 = b1 + 1;
        c1 - 1
    }

    fn four(&self, a: i32) -> i32 {
        let b4 = a * 4;
        let c4 = b4 + 4;
        c4 - 1
    }

    fn five(&self, a: i32) -> i32 {
        let b5 = a * 5;
        let c5 = b5 + 5;
        c5 - 1
    }
}
