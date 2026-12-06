(module
  (memory (export "memory") 8)

  (func (export "scanAll")
    (param $ptr i32) (param $len i32) (param $out i32) (param $mode i32) (param $delim i32)
    (result i32)
    (local $i i32)
    (local $end i32)
    (local $v v128)
    (local $special v128)
    (local $bits i32)
    (local $nbits i32)
    (local $count i32)
    (local $bit i32)
    (local $firstNon i32)
    (local $ch i32)
    (local $matched i32)
    (local $j i32)

    (local.set $i (i32.const 0))
    (local.set $end (i32.sub (local.get $len) (i32.const 16)))

    (block $simdDone
      (loop $simdLoop
        (br_if $simdDone (i32.gt_s (local.get $i) (local.get $end)))

        (local.set $v
          (v128.load align=1 (i32.add (local.get $ptr) (local.get $i))))

        (local.set $special
          (v128.or
            (v128.or
              (i8x16.eq (local.get $v) (i8x16.splat (i32.const 34)))
              (i8x16.eq (local.get $v) (i8x16.splat (local.get $delim))))
            (v128.or
              (i8x16.eq (local.get $v) (i8x16.splat (i32.const 13)))
              (i8x16.eq (local.get $v) (i8x16.splat (i32.const 10))))))

        (if (i32.eq (local.get $mode) (i32.const 1))
          (then
            (local.set $special
              (v128.or
                (local.get $special)
                (v128.or
                  (v128.or
                    (v128.or
                      (i8x16.eq (local.get $v) (i8x16.splat (i32.const 92)))
                      (i8x16.eq (local.get $v) (i8x16.splat (i32.const 123))))
                    (v128.or
                      (i8x16.eq (local.get $v) (i8x16.splat (i32.const 125)))
                      (i8x16.eq (local.get $v) (i8x16.splat (i32.const 91)))))
                  (v128.or
                    (v128.or
                      (i8x16.eq (local.get $v) (i8x16.splat (i32.const 93)))
                      (i8x16.eq (local.get $v) (i8x16.splat (i32.const 44))))
                    (v128.or
                      (i8x16.eq (local.get $v) (i8x16.splat (i32.const 32)))
                      (i8x16.eq (local.get $v) (i8x16.splat (i32.const 9))))))))))

        (local.set $bits (i8x16.bitmask (local.get $special)))
        (local.set $nbits
          (i8x16.bitmask
            (v128.and (local.get $v) (i8x16.splat (i32.const 128)))))

        (if (i32.eqz (local.get $nbits))
          (then
            (block $noNonAsciiBitsDone
              (loop $noNonAsciiBits
                (br_if $noNonAsciiBitsDone (i32.eqz (local.get $bits)))
                (local.set $bit (i32.ctz (local.get $bits)))
                (i32.store
                  (i32.add
                    (local.get $out)
                    (i32.shl (local.get $count) (i32.const 2)))
                  (i32.add (local.get $i) (local.get $bit)))
                (local.set $count (i32.add (local.get $count) (i32.const 1)))
                (local.set $bits
                  (i32.and (local.get $bits)
                    (i32.sub (local.get $bits) (i32.const 1))))
                (br $noNonAsciiBits)))
            (local.set $i (i32.add (local.get $i) (i32.const 16)))
            (br $simdLoop)))

        (local.set $firstNon (i32.ctz (local.get $nbits)))
        (block $nonAsciiBitsDone
          (loop $nonAsciiBits
            (br_if $nonAsciiBitsDone (i32.eqz (local.get $bits)))
            (local.set $bit (i32.ctz (local.get $bits)))
            (br_if $nonAsciiBitsDone
              (i32.ge_u (local.get $bit) (local.get $firstNon)))
            (i32.store
              (i32.add
                (local.get $out)
                (i32.shl (local.get $count) (i32.const 2)))
              (i32.add (local.get $i) (local.get $bit)))
            (local.set $count (i32.add (local.get $count) (i32.const 1)))
            (local.set $bits
              (i32.and (local.get $bits)
                (i32.sub (local.get $bits) (i32.const 1))))
            (br $nonAsciiBits)))

        ;; Store the fallback byte position and report how many positions are valid.
        (i32.store
          (i32.add
            (local.get $out)
            (i32.shl (local.get $count) (i32.const 2)))
          (i32.add (local.get $i) (local.get $firstNon)))
        (return (i32.sub (i32.const 0) (i32.add (local.get $count) (i32.const 1))))
      )
    )

    ;; Scalar tail, including the non-ASCII fallback.
    (local.set $j (local.get $i))
    (block $tailDone
      (loop $tailLoop
        (br_if $tailDone (i32.ge_s (local.get $j) (local.get $len)))
        (local.set $ch (i32.load8_u (i32.add (local.get $ptr) (local.get $j))))
        (if (i32.ge_u (local.get $ch) (i32.const 128))
          (then
            (i32.store
              (i32.add
                (local.get $out)
                (i32.shl (local.get $count) (i32.const 2)))
              (local.get $j))
            (return (i32.sub (i32.const 0) (i32.add (local.get $count) (i32.const 1))))))

        (local.set $matched
          (i32.or
            (i32.or
              (i32.eq (local.get $ch) (i32.const 34))
              (i32.eq (local.get $ch) (local.get $delim)))
            (i32.or
              (i32.eq (local.get $ch) (i32.const 13))
              (i32.eq (local.get $ch) (i32.const 10)))))

        (if (i32.eq (local.get $mode) (i32.const 1))
          (then
            (local.set $matched
              (i32.or
                (local.get $matched)
                (i32.or
                  (i32.or
                    (i32.or
                      (i32.eq (local.get $ch) (i32.const 92))
                      (i32.eq (local.get $ch) (i32.const 123)))
                    (i32.or
                      (i32.eq (local.get $ch) (i32.const 125))
                      (i32.eq (local.get $ch) (i32.const 91))))
                  (i32.or
                    (i32.or
                      (i32.eq (local.get $ch) (i32.const 93))
                      (i32.eq (local.get $ch) (i32.const 44)))
                    (i32.or
                      (i32.eq (local.get $ch) (i32.const 32))
                      (i32.eq (local.get $ch) (i32.const 9)))))))))

        (if (local.get $matched)
          (then
            (i32.store
              (i32.add
                (local.get $out)
                (i32.shl (local.get $count) (i32.const 2)))
              (local.get $j))
            (local.set $count (i32.add (local.get $count) (i32.const 1)))))

        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (br $tailLoop)))
    (local.get $count)
  )
)
